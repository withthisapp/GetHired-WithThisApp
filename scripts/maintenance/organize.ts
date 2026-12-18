/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Maintenance
 * @description Organize
 */

import { header } from "./headers.ts";
import { inventory } from "../inventory.ts";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { isMap, isSeq, parseDocument } from "yaml";

const [action = "", ...args] = process.argv.slice(2);
if (
    ![
        "comment",
        "cloc",
        "refresh-cloc",
        "sort-all",
        "sort-workspace",
        "sort-dependencies",
        "organize",
        "check",
    ].includes(action) ||
    args.some((arg) => arg !== "--dry-run")
) {
    throw new Error("Invalid task or option");
}
const dry = action === "check" || args.includes("--dry-run");
const all = action === "organize" || action === "check";
const sort = all || action === "sort-all";
const paths = inventory();
function update(path: string, content: string) {
    if (existsSync(path) && readFileSync(path, "utf8") === content) {
        return;
    }
    console.log((dry ? "Would update " : "Updated ") + path);
    if (action === "check") {
        process.exitCode = 1;
    }
    if (!dry) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
    }
}

if (sort || action === "sort-dependencies") {
    for (const path of paths.filter((file) => basename(file) === "package.json")) {
        const pkg = JSON.parse(readFileSync(path, "utf8"));
        for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
            if (pkg[key]) {
                pkg[key] = Object.fromEntries(
                    Object.keys(pkg[key])
                        .sort()
                        .map((name) => [name, pkg[key][name]]),
                );
            }
        }
        update(path, JSON.stringify(pkg, null, 2) + "\n");
    }
}
if (sort || action === "sort-workspace") {
    const path = "pnpm-workspace.yaml";
    const doc = parseDocument(readFileSync(path, "utf8"));
    if (doc.errors[0]) {
        throw doc.errors[0];
    }
    const compare = (a: unknown, b: unknown) => String(a).localeCompare(String(b), "en");
    for (const key of ["packages", "allowBuilds", "catalog"]) {
        const node = doc.get(key);
        if (isSeq(node)) {
            node.items.sort(compare);
        }
        if (isMap(node)) {
            node.items.sort((a, b) => compare(a.key, b.key));
        }
    }
    update(path, doc.toString({ lineWidth: 0 }));
}
if (all || action === "refresh-cloc" || action === "cloc") {
    const list = "config/cloc-includes.txt";
    update(list, paths.join("\n") + "\n");
    if (action === "cloc" && !dry) {
        execFileSync("cloc", ["--list-file=" + list], { stdio: "inherit" });
    }
}
if (all || action === "comment") {
    for (const path of paths) {
        if (/\.[cm]?[jt]sx?$/.test(path) && !path.endsWith(".d.ts")) {
            update(path, header(path, readFileSync(path, "utf8")));
        }
    }
}
