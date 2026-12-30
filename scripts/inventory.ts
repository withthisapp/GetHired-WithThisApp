/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts
 * @description Inventory
 */

import { globSync, readFileSync } from "node:fs";
import { parse } from "yaml";

export const workspace = parse(readFileSync("pnpm-workspace.yaml", "utf8")) as {
    packages: string[];
    catalog: Record<string, string>;
    minimumReleaseAge: number;
    update: { ignoreDeps: string[] };
};
export function inventory() {
    const patterns = workspace.packages.map((pattern) => pattern + "/**/*");
    const files = globSync([...patterns, "scripts/**/*", "make/*.mk", "*.config.mjs"], {
        exclude: ["**/node_modules/**", "**/dist/**", "**/coverage/**", "**/.turbo/**"],
    });
    return [
        "package.json",
        "tsconfig.json",
        "Makefile",
        "pnpm-workspace.yaml",
        ".oxfmtrc.json",
        ".oxlintrc.json",
        ...files
            .filter((file) => /\.(?:[cm]?[jt]sx?|astro|css|html|mk|json|svg)$/.test(file))
            .map((file) => file.replaceAll("\\", "/")),
    ].sort();
}
