/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Tex
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync } from "fflate";

const targets: Record<string, [string, string]> = {
    "darwin-arm64": ["aarch64-apple-darwin.tar.gz", "a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667"],
    "darwin-x64": ["x86_64-apple-darwin.tar.gz", "7c90ef5b6ddb1eb1937e4337add5237b79338e4b9676459fa91187d24d6cdf80"],
    "linux-x64": [
        "x86_64-unknown-linux-musl.tar.gz",
        "8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7",
    ],
    "linux-arm64": [
        "aarch64-unknown-linux-musl.tar.gz",
        "b10954a95404f3ab2328d2fa59a5ebab8e657f893fab096f98be8db7c0c979b8",
    ],
    "win32-x64": ["x86_64-pc-windows-msvc.zip", "f61ce51f0b0ade1015b7de7ef368541c5424e9756ecbd0d7af97d6d48030845f"],
};
const root = "dist/tex";
const bundle = root + "/bundle";
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

async function fetchBytes(url: string, range?: [number, number]) {
    for (let attempt = 0; ; attempt++) {
        try {
            const response = await fetch(url, {
                signal: AbortSignal.timeout(90000),
                headers: range ? { Range: "bytes=" + range.join("-") } : {},
            });
            if (response.status !== (range ? 206 : 200)) {
                await response.body?.cancel();
                throw new Error("HTTP " + response.status + " for " + url);
            }
            return new Uint8Array(await response.arrayBuffer());
        } catch (error) {
            if (attempt >= 2) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        }
    }
}

async function matches(path: string, hash: string) {
    return readFile(path).then(
        (bytes) => digest(bytes) === hash,
        () => false,
    );
}
async function save(path: string, bytes: Uint8Array, hash: string) {
    if (digest(bytes) !== hash) {
        throw new Error("Unexpected LaTeX resource digest for " + path);
    }
    await writeFile(path, bytes);
}

// Resolve the pinned TeX Live subset at build time. Adjacent files share
// one range request. The desktop never contacts a TeX mirror.
async function resources() {
    const lock = await readFile(new URL("./tex.lock", import.meta.url));
    await mkdir(bundle, { recursive: true });
    type File = { start: number; end: number; path: string; hash: string };
    const ranges: File[][] = [];
    for (const line of lock.toString().trim().split(/\r?\n/)) {
        const [offset, length, name, hash] = line.split(" ");
        if (!offset || !length || !name || !hash) {
            throw new Error("Invalid TeX lock entry");
        }
        const path = join(bundle, name);
        if (await matches(path, hash)) {
            continue;
        }
        const start = Number(offset);
        if (!ranges.length || start - ranges.at(-1)!.at(-1)!.end > 65536) {
            ranges.push([]);
        }
        ranges.at(-1)!.push({ start, end: start + Number(length), path, hash });
    }
    const worker = async () => {
        for (let files; (files = ranges.pop());) {
            const start = files[0]!.start;
            const data = await fetchBytes("https://data1b.fullyjustified.net/tlextras-2022.0r0.tar", [
                start,
                files.at(-1)!.end - 1,
            ]);
            for (const f of files) {
                await save(f.path, data.subarray(f.start - start, f.end - start), f.hash);
            }
        }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    const noto = "https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/";
    for (const [name, url, hash] of [
        [
            "NotoSansCJKsc-Regular.otf",
            "Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
            "2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b",
        ],
        ["Noto-LICENSE", "LICENSE", "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2"],
    ] as const) {
        const path = join(bundle, name);
        if (!(await matches(path, hash))) {
            await save(path, await fetchBytes(noto + url), hash);
        }
    }
    await writeFile(join(bundle, "font-notices.txt"), await readFile(new URL("./font-notices.txt", import.meta.url)));
    await writeFile(join(bundle, "SHA256SUM"), digest(lock) + "\n");
}

async function compiler(arch: string) {
    const [archive, hash] = targets[process.platform + "-" + arch] ?? [];
    if (!archive) {
        throw new Error("Unsupported Tectonic target " + arch);
    }
    const dir = join(root, arch);
    await mkdir(dir, { recursive: true });
    const name = process.platform === "win32" ? "tectonic.exe" : "tectonic";
    const path = join(dir, name);
    const stamp = join(root, arch + ".sha256");
    const cached = await readFile(stamp, "utf8").catch(() => "");
    if (cached.startsWith(hash + " ") && (await matches(path, cached.slice(65)))) {
        return;
    }
    const data = await fetchBytes(
        "https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/tectonic-0.17.0-" +
            archive,
    );
    if (digest(data) !== hash) {
        throw new Error("Invalid Tectonic release archive");
    }
    const temp = await mkdtemp(root + "/stage-");
    try {
        if (name.endsWith(".exe")) {
            const executable = unzipSync(data)[name];
            if (!executable) {
                throw new Error("Missing Tectonic executable");
            }
            await writeFile(join(temp, name), executable);
        } else {
            await writeFile(join(temp, archive), data);
            execFileSync("tar", ["-xzf", archive, name], { cwd: temp });
            await chmod(join(temp, name), 0o755);
        }
        await rename(join(temp, name), path);
        await writeFile(stamp, hash + " " + digest(await readFile(path)));
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
}

export async function prepareTex(architectures: string[] = [process.arch]) {
    await Promise.all([resources(), ...architectures.map(compiler)]);
}
