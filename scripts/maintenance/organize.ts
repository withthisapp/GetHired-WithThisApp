/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Maintenance
 * @description Organize
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, extname } from "node:path";
import { isMap, isSeq, parseDocument } from "yaml";

const [action, ...args] = process.argv.slice(2);
if (!["comment", "cloc", "refresh-cloc", "sort-all", "sort-workspace", "sort-dependencies", "organize", "check"].includes(action)
    || args.some(arg => arg !== "--dry-run")) throw new Error("Invalid task or option");
const dry = action === "check" || args.includes("--dry-run");
const all = action === "organize" || action === "check";
const sort = all || action === "sort-all";
const paths = ["package.json", "tsconfig.json", "Makefile", "pnpm-workspace.yaml"];

function collect(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (["node_modules", "dist", "coverage", ".git", ".turbo"].includes(entry.name)) continue;
        const file = directory + "/" + entry.name;
        if (entry.isDirectory()) collect(file);
        else if (entry.isFile() && /\.(?:[cm]?[jt]sx?|css|html|mk|json|svg)$/.test(file)) paths.push(file);
    }
}

function update(path: string, content: string) {
    if (existsSync(path) && readFileSync(path, "utf8") === content) return;
    console.log((dry ? "Would update " : "Updated ") + path);
    if (action === "check") process.exitCode = 1;
    if (!dry) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
    }
}

function title(input: string) {
    return input.split(/[-_.]/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

function header(path: string) {
    const source = readFileSync(path, "utf8");
    const prefix = source.match(/^#!.*\n/)?.[0] ?? "";
    const body = source.slice(prefix.length);
    const old = body.match(/^\/\*\*\n \* @author [^\n]*\n[\s\S]*?\*\/\n*/)?.[0] ?? "";
    const extras = old.split("\n").filter(line => line.startsWith(" * ") &&
        !/^ \* @(author|package|namespace|description) /.test(line));
    const parts = dirname(path).split("/");
    const scripts = parts[0] === "scripts";
    const family = parts[0] === "packages-ui" ? "UI " :
        parts[0].startsWith("packages-") ? title(parts[0].slice("packages-".length)) + " " : "";
    const group = scripts ? "Scripts" : family + title(parts[1]);
    const namespace = parts.slice(scripts ? 0 : 2).filter(part => part !== "src")
        .map(part => title(part).replaceAll(" ", "")).join("_") || "Root";
    const description = title(basename(path, extname(path)));
    update(path, prefix + [
        "/**", " * @author GetHired Contributers", " * @package " + group,
        " * @namespace " + namespace, " * @description " + description, ...extras,
        " */", "", body.slice(old.length).trimStart(),
    ].join("\n"));
}

for (const dir of ["apps", "packages-agent", "packages-browser", "packages-career", "packages-ui", "packages-tools", "scripts", "make"]) collect(dir);
paths.sort();
if (sort || action === "sort-dependencies") {
    for (const path of paths.filter(path => basename(path) === "package.json")) {
        const pkg = JSON.parse(readFileSync(path, "utf8"));
        for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
            if (pkg[key]) pkg[key] = Object.fromEntries(Object.keys(pkg[key]).sort().map(name => [name, pkg[key][name]]));
        }
        update(path, JSON.stringify(pkg, null, 2) + "\n");
    }
}
if (sort || action === "sort-workspace") {
    const path = "pnpm-workspace.yaml";
    const doc = parseDocument(readFileSync(path, "utf8"));
    if (doc.errors.length) throw doc.errors[0];
    const compare = (a: unknown, b: unknown) => String(a).localeCompare(String(b), "en");
    for (const key of ["packages", "allowBuilds", "catalog"]) {
        const node = doc.get(key);
        if (isSeq(node)) node.items.sort(compare);
        if (isMap(node)) node.items.sort((a, b) => compare(a.key, b.key));
    }
    update(path, doc.toString({ lineWidth: 0 }));
}
if (all || action === "refresh-cloc" || action === "cloc") {
    const list = "config/cloc-includes.txt";
    update(list, paths.join("\n") + "\n");
    if (action === "cloc" && !dry) execFileSync("cloc", ["--list-file=" + list], { stdio: "inherit" });
}
if (all || action === "comment") {
    for (const path of paths) {
        if (/\.[cm]?[jt]sx?$/.test(path) && !path.endsWith(".d.ts")) header(path);
    }
}
