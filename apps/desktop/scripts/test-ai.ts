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
const evaluate = process.argv.includes("--evaluate");
const development = (application || evaluate) && process.env.LIVE_KEY === "development";
const key = process.env.OPENAI_API_KEY?.trim();
delete process.env.OPENAI_API_KEY;
if (!key && !development) {
    console.error("Set OPENAI_API_KEY in the test environment. No browser or model request started.");
    process.exit(1);
}

const live = application ? "live-application" : "live-autofill";
const entry = evaluate ? "evaluate-memory" : live;
const timeout = { "evaluate-memory": 390000, "live-application": 240000, "live-autofill": 180000 }[entry];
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
            timeout,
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
