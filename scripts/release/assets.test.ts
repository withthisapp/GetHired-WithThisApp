/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Assets Test
 */

import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { releaseAssets } from "./assets.ts";

test("stable installers retain versioned updater names, beta omits aliases and damaged downloads stop publication", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "release-assets-"));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    const sha512 = createHash("sha512").update("file").digest("base64");
    for (const platform of ["linux", "win32"] as const) {
        const linux = platform === "linux";
        for (const beta of [true, false]) {
            const version = beta ? "1.0.0-beta.1" : "1.0.0";
            const url = "Get-Hired-" + version + (linux ? "-linux-x86_64.AppImage" : "-win-x64.exe");
            const manifest = (beta ? "beta" : "latest") + (linux ? "-linux" : "") + ".yml";
            writeFileSync(join(root, url), "file");
            if (!linux) {
                writeFileSync(join(root, url + ".blockmap"), "map");
            }
            writeFileSync(join(root, manifest), JSON.stringify({ version, files: [{ url, sha512, size: 4 }] }));
            const { files, aliases } = await releaseAssets(root, version, platform);
            assert.equal(files[0]!.name, url);
            if (beta) {
                assert.equal(aliases.length, 0);
            } else {
                assert.deepEqual(aliases, [
                    { ...files[0], name: linux ? "Get-Hired-linux-x64.AppImage" : "Get-Hired-windows-x64.exe" },
                ]);
            }
            writeFileSync(join(root, url), "bad!");
            await assert.rejects(releaseAssets(root, version, platform), /checksum/);
        }
    }
});
