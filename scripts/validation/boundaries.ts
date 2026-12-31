/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Validation
 * @description Boundaries
 */

import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { posix as path } from "node:path";
import ts from "typescript";
import { inventory } from "../inventory.ts";

type Manifest = {
    name: string;
    exports?: string | Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
};

export function parseManifest(file: string, source: string) {
    const manifest: unknown = JSON.parse(source);
    if (
        !manifest ||
        typeof manifest !== "object" ||
        !("name" in manifest) ||
        typeof manifest.name !== "string" ||
        !manifest.name.trim()
    ) {
        throw new Error(file + ": expected a workspace name");
    }
    for (const key of ["dependencies", "peerDependencies", "devDependencies"] as const) {
        const entries: unknown = Reflect.get(manifest, key);
        if (
            entries !== undefined &&
            (!entries ||
                typeof entries !== "object" ||
                Array.isArray(entries) ||
                Object.entries(entries).some(
                    ([name, version]) => !name.trim() || typeof version !== "string" || !version.trim(),
                ))
        ) {
            throw new Error(file + ": expected a dependency map of strings in " + key);
        }
    }
    return manifest as Manifest;
}

export function checkCycles(graph: Map<string, Set<string>>) {
    const visited = new Set<string>();
    const stack = new Set<string>();
    function walk(node: string) {
        if (stack.has(node)) {
            const route = [...stack];
            throw new Error("Dependency cycle: " + [...route.slice(route.indexOf(node)), node].join(" -> "));
        }
        if (visited.has(node)) {
            return;
        }
        stack.add(node);
        for (const next of graph.get(node) ?? []) {
            walk(next);
        }
        stack.delete(node);
        visited.add(node);
    }
    for (const key of graph.keys()) {
        walk(key);
    }
}

export function references(file: string, source: string) {
    const imports = new Map<string, boolean>();
    function record(name: string, typeOnly = false) {
        imports.set(name, (imports.get(name) ?? true) && typeOnly);
    }
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    function visit(node: ts.Node) {
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
            if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
                record(
                    node.moduleSpecifier.text,
                    ts.isImportDeclaration(node)
                        ? node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
                        : node.isTypeOnly,
                );
            }
        } else if (
            ts.isImportTypeNode(node) &&
            ts.isLiteralTypeNode(node.argument) &&
            ts.isStringLiteralLike(node.argument.literal)
        ) {
            record(node.argument.literal.text, true);
        } else if (
            ts.isCallExpression(node) &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                ["require", "require.resolve", "import.meta.resolve"].includes(node.expression.getText(tree)))
        ) {
            const target = node.arguments[0];
            if (!target || !ts.isStringLiteralLike(target)) {
                throw new Error(file + ": expected a literal module specifier");
            }
            record(target.text);
        }
        ts.forEachChild(node, visit);
    }
    visit(tree);
    return imports;
}

export function checkBoundaries(files: string[]) {
    const manifests = new Map<string, Manifest>();
    const packages = new Map<string, Set<string>>();
    const sources = new Map<string, Set<string>>();
    const maintained = new Set(files);
    for (const file of files.filter((f) => path.basename(f) === "package.json")) {
        const manifest = parseManifest(file, readFileSync(file, "utf8"));
        const dir = path.dirname(file);
        if (packages.has(manifest.name)) {
            throw new Error("Duplicate workspace: " + manifest.name);
        }
        manifests.set(dir, manifest);
        packages.set(
            manifest.name,
            new Set(
                Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.devDependencies }),
            ),
        );
    }
    checkCycles(packages);
    const owner = (file: string) => file.split("/").slice(0, 2).join("/");
    for (const file of files) {
        if (!/^(apps|packages-[^/]+)\/[^/]+\/src\/.*\.tsx?$/.test(file)) {
            continue;
        }
        const directory = owner(file);
        const manifest = manifests.get(directory);
        if (!manifest) {
            throw new Error(file + ": missing package manifest");
        }
        const declared = {
            ...(directory.startsWith("apps/") ? manifest.devDependencies : {}),
            ...manifest.dependencies,
            ...manifest.peerDependencies,
        };
        const dependencies = new Set<string>();
        sources.set(file, dependencies);
        for (const [specifier, typeOnly] of references(file, readFileSync(file, "utf8"))) {
            const name = specifier.split("?")[0]!;
            if (isBuiltin(name)) {
                continue;
            }
            if (name.startsWith(".")) {
                const target = path.join(path.dirname(file), name);
                if (owner(target) !== directory) {
                    throw new Error(file + ": cross-package path " + name);
                }
                if (!maintained.has(target)) {
                    throw new Error(file + ": missing source " + name);
                }
                dependencies.add(target);
                continue;
            }
            const pkg = name
                .split("/")
                .slice(0, name.startsWith("@") ? 2 : 1)
                .join("/");
            if (!Object.hasOwn(declared, pkg) && !(typeOnly && Object.hasOwn(manifest.devDependencies ?? {}, pkg))) {
                throw new Error(file + ": undeclared dependency " + pkg);
            }
            if (!pkg.startsWith("@get-hired/")) {
                continue;
            }
            const target = [...manifests.values()].find((m) => m.name === pkg);
            const key = "." + name.slice(pkg.length);
            const exposed =
                typeof target?.exports === "string" ? key === "." : Object.hasOwn(target?.exports ?? {}, key);
            if (!exposed) {
                throw new Error(file + ": private or missing export " + name);
            }
        }
    }
    checkCycles(sources);
}

if (import.meta.main) {
    checkBoundaries(inventory());
}
