/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Version
 */

import { apply, planRelease, preview } from "@get-hired/release/changesets";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const target = process.env.GET_HIRED_CHANGESET_TARGET || "apps/desktop";
if (target !== "apps/desktop") {
    throw new Error("Expected TARGET=apps/desktop");
}
function prepare() {
    const plan = planRelease(root, target, process.env.GET_HIRED_CHANNEL);
    if (!plan) {
        console.log("No pending release changesets");
        return [];
    }
    const { current, next, entry } = plan;
    console.log(
        target,
        current.version,
        "build",
        current.build,
        "->",
        next.version,
        "build",
        next.build,
        "(" + entry.bump + ")",
    );
    for (const id of Object.keys(entry.digests)) {
        console.log("  " + id);
    }
    return plan.writes;
}

const command = process.argv[2];
if (command === "plan") {
    preview(root, prepare);
} else if (command === "apply") {
    const result = apply(root, prepare);
    if (result === "recovered") {
        console.log("Recovered the interrupted release. New notes remain pending.");
    }
    if (result === "applied") {
        console.log("Updated version and quarterly release history.");
    }
} else {
    throw new Error("Expected plan or apply");
}
