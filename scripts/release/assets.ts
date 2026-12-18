/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Assets
 */

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import type { Asset } from "./github.ts";

async function fingerprint(root: string, name: string, expected?: { size: number; sha512: string }): Promise<Asset> {
    const path = join(root, name);
    const file = await lstat(path);
    if (!file.isFile() || !file.size) {
        throw new Error("Missing or empty artifact " + name);
    }
    const sha256 = createHash("sha256");
    const sha512 = createHash("sha512");
    for await (const chunk of createReadStream(path)) {
        sha256.update(chunk);
        if (expected) {
            sha512.update(chunk);
        }
    }
    if (expected && (expected.size !== file.size || expected.sha512 !== sha512.digest("base64"))) {
        throw new Error("Updater checksum mismatch for " + name);
    }
    return { name, path, size: file.size, digest: "sha256:" + sha256.digest("hex") };
}

// Aliases share the original bytes. Never rewrite a signed binary or its update manifest.
export async function releaseAssets(root: string, version: string, platform: NodeJS.Platform, macArch = "both") {
    const beta = version.includes("-beta.");
    let suffix;
    if (platform === "darwin") {
        suffix = "-mac";
    } else if (platform === "linux") {
        suffix = "-linux";
    } else {
        suffix = "";
    }
    const manifest = (beta ? "beta" : "latest") + suffix + ".yml";
    const metadata = parse(await readFile(join(root, manifest), "utf8"));
    if (metadata.version !== version) {
        throw new Error("Wrong version in " + manifest);
    }
    const expected = new Map<string, string>();
    if (platform === "darwin") {
        for (const arch of macArch === "both" ? ["arm64", "x64"] : [macArch]) {
            expected.set("mac-" + arch + ".zip", "");
            expected.set("mac-" + arch + ".dmg", "macos-" + arch + ".dmg");
        }
    } else if (platform === "win32") {
        expected.set("win-x64.exe", "windows-x64.exe");
    } else if (platform === "linux") {
        expected.set("linux-x86_64.AppImage", "linux-x64.AppImage");
    } else {
        throw new Error("Unsupported release platform");
    }
    const files: Asset[] = [];
    const aliases: Asset[] = [];
    const prefix = "Get-Hired-" + version + "-";
    for (const entry of metadata.files) {
        const name: string = entry.url;
        const key = name.slice(prefix.length);
        const alias = expected.get(key);
        if (!name.startsWith(prefix) || alias === undefined) {
            throw new Error("Unexpected artifact " + name);
        }
        expected.delete(key);
        const asset = await fingerprint(root, name, entry);
        files.push(asset);
        if (platform !== "linux") {
            files.push(await fingerprint(root, name + ".blockmap"));
        }
        if (alias && !beta) {
            aliases.push({ ...asset, name: "Get-Hired-" + alias });
        }
    }
    if (expected.size) {
        throw new Error("Missing updater artifacts: " + [...expected.keys()].join(", "));
    }
    files.push(await fingerprint(root, manifest));
    return { files, aliases };
}
