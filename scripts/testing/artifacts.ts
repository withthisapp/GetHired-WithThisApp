/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Artifacts
 */

import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { readVersion } from "@get-hired/release/version";
import { releaseAssets } from "../release/assets.ts";

const { version } = readVersion("apps/desktop/version.json");
const root = "apps/desktop/dist";
const arch = process.env.GET_HIRED_MAC_ARCHS === "both" ? "both" : process.arch;
const { files, aliases } = await releaseAssets(join(root, "release"), version, process.platform, arch);
console.log("Verified updater artifacts", ...files.map((file) => file.name));
if (process.argv.includes("--downloads") && aliases.length) {
    const dir = join(root, "downloads");
    await mkdir(dir, { recursive: true });
    for (const asset of aliases) {
        await copyFile(asset.path, join(dir, asset.name));
    }
    console.log("Stable downloads", ...aliases.map((file) => file.name));
}
