/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Validation
 * @description Workflows
 */

import { globSync, readFileSync } from "node:fs";
import { parse } from "yaml";

export function checkPins(file: string, tree: unknown) {
    if (!tree || typeof tree !== "object") {
        return;
    }
    for (const [key, value] of Object.entries(tree)) {
        if (key === "uses") {
            if (
                typeof value !== "string" ||
                (!value.startsWith("./") && !/^[\w.-]+\/[\w./-]+@[a-f0-9]{40}$/.test(value))
            ) {
                throw new Error(file + ": external actions must use a full commit SHA");
            }
        } else {
            checkPins(file, value);
        }
    }
}
if (import.meta.main) {
    for (const file of globSync([".github/workflows/*.{yml,yaml}", ".github/actions/**/action.{yml,yaml}"])) {
        checkPins(file, parse(readFileSync(file, "utf8")));
    }
}
