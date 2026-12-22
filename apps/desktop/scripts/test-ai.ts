/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Test Ai
 */

import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

const application = process.argv.includes("--application");
const development = application && process.env.LIVE_KEY === "development";
const key = process.env.OPENAI_API_KEY?.trim();
delete process.env.OPENAI_API_KEY;
if (!key && !development) {
    console.error("Set OPENAI_API_KEY in the test environment. No browser or model request started.");
    process.exit(1);
}

const entry = application ? "live-application" : "live-autofill";
const outfile = "dist/" + entry + ".cjs";
await build({
    entryPoints: ["scripts/" + entry + ".ts"],
    platform: "node",
    bundle: true,
    external: ["electron"],
    define: { "process.env.GET_HIRED_DEV_URL": "undefined" },
    outfile,
});

// Neither the renderer environment nor command line receives a key.
const electron: string = createRequire(import.meta.url)("electron");
const profile = await mkdtemp(join(tmpdir(), "get-hired-live-"));
try {
    const result = spawnSync(
        electron,
        ["--user-data-dir=" + profile, ...(development ? [] : ["--use-mock-keychain"]), outfile],
        {
            input: development ? "" : key,
            env: { ...process.env, LIVE_PROFILE: profile },
            stdio: ["pipe", "inherit", "inherit"],
            timeout: application ? 240000 : 180000,
            killSignal: "SIGKILL",
        },
    );
    if (result.error) {
        console.error("The live check could not start or timed out.");
    }
    process.exitCode = result.status ?? 1;
} finally {
    await rm(profile, { recursive: true, force: true });
}
