/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Publish
 */

import { releaseAssets } from "./assets.ts";
import { publish } from "./github.ts";
import { releaseDetails } from "./transition.ts";

if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.GITHUB_REF !== "refs/heads/main" ||
    process.env.GITHUB_EVENT_NAME !== "push"
) {
    throw new Error("Expected the main branch release workflow");
}

const { version, build, notes } = releaseDetails();
const assets = [];
for (const platform of ["darwin", "win32", "linux"] as const) {
    const { files, aliases } = await releaseAssets("installers", version, platform);
    assets.push(...files, ...aliases);
}
const result = await publish(
    {
        version,
        build,
        notes,
        source: process.env.GITHUB_REPOSITORY!,
        destination: process.env.DESTINATION!,
        sha: process.env.GITHUB_SHA!,
        sourceToken: process.env.SOURCE_TOKEN!,
        releaseToken: process.env.RELEASE_TOKEN!,
    },
    assets,
);
console.log("Get Hired", version, "build", build, result);
