/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Prepare
 */

import { appendFileSync } from "node:fs";
import { transition } from "./transition.ts";

const release = transition(process.env.BEFORE ?? "");
if (release) {
    const { version, build } = release;
    console.log("Preparing desktop", version, "build", build);
    appendFileSync(process.env.GITHUB_OUTPUT!, "version=" + version + "\nbuild=" + build + "\n");
} else {
    console.log("Product version unchanged. Skipping distribution.");
}
