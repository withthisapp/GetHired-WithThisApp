/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Maintenance
 * @description Headers
 */

import { basename, dirname, extname } from "node:path";
function title(input: string) {
    return input
        .split(/[-_.]/)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

export function header(path: string, source: string) {
    const prefix = source.match(/^#!.*\n/)?.[0] ?? "";
    const body = source.slice(prefix.length);
    const old = body.match(/^\/\*\*\n \* @author [^\n]*\n[\s\S]*?\*\/\n*/)?.[0] ?? "";
    const extras = old
        .split("\n")
        .filter((line) => line.startsWith(" * ") && !/^ \* @(author|package|namespace|description) /.test(line));
    const parts = dirname(path).split(/[\\/]/);
    const scripts = parts[0] === "scripts";
    let family;
    if (parts[0] === "packages-ui") {
        family = "UI ";
    } else if (parts[0]?.startsWith("packages-")) {
        family = title(parts[0].slice("packages-".length)) + " ";
    } else {
        family = "";
    }
    let group;
    if (scripts) {
        group = "Scripts";
    } else if (parts[1]) {
        group = family + title(parts[1]);
    } else {
        group = "Root";
    }
    const namespace =
        parts
            .slice(scripts ? 0 : 2)
            .filter((part) => part !== "src")
            .map((part) => title(part).replaceAll(" ", ""))
            .join("_") || "Root";
    const description = title(basename(path, extname(path)));
    return (
        prefix +
        [
            "/**",
            " * @author GetHired Contributors",
            " * @package " + group,
            " * @namespace " + namespace,
            " * @description " + description,
            ...extras,
            " */",
            "",
            body.slice(old.length).trimStart(),
        ].join("\n")
    );
}
