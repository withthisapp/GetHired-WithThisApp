/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Changeset
 */

import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const target = process.env.GET_HIRED_CHANGESET_TARGET || "apps/desktop";
const bump = process.env.GET_HIRED_CHANGESET_BUMP || "patch";
if (target !== "apps/desktop" || !["patch", "minor", "major"].includes(bump)) {
    throw new Error("Expected TARGET=apps/desktop and BUMP=patch, minor or major");
}
let summary = process.env.GET_HIRED_CHANGESET_SUMMARY?.trim();
if (!summary && process.stdin.isTTY) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
        summary = (await prompt.question("Desktop change (" + bump + "): ")).trim();
    } finally {
        prompt.close();
    }
}
if (!summary) {
    throw new Error("Provide a nonempty SUMMARY");
}
const file = ".changeset/desktop-" + randomUUID() + ".md";
writeFileSync(file, '---\n"apps/desktop": ' + bump + "\n---\n\n" + summary + "\n", { flag: "wx" });
console.log("Created " + file);
