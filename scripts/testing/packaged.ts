/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Packaged
 */

import { strict as assert } from "node:assert";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron } from "playwright";
import { readVersion } from "@get-hired/release/version";

const { version, build } = readVersion("apps/desktop/version.json");
const binary = process.platform === "darwin" ?
    (process.arch === "arm64" ? "mac-arm64" : "mac") + "/Get Hired.app/Contents/MacOS/Get Hired" :
    process.platform === "win32" ? "win-unpacked/Get Hired.exe" : "linux-unpacked/get-hired";
const dir = await mkdtemp(join(await realpath(tmpdir()), "get-hired-package-"));
try {
    await writeFile(join(dir, "updates.json"), JSON.stringify({ automatic: false }));
    const app = await _electron.launch({
        executablePath: resolve("apps/desktop/dist/release", binary),
        args: ["--user-data-dir=" + dir, "--use-mock-keychain", "--password-store=basic"], chromiumSandbox: true, timeout: 20000,
    });
    try {
        const page = await app.firstWindow({ timeout: 15000 });
        assert.deepEqual(await app.evaluate(({ app }) => [app.isPackaged, app.getName(), app.getVersion(), app.getPath("userData")]),
            [true, "Get Hired", version, dir]);
        await page.waitForURL(/^file:/);
        await page.locator("aside").getByRole("button", { name: "Settings", exact: true }).click();
        await page.getByRole("heading", { name: "About & updates" }).waitFor();
        await page.getByText("Get Hired · Version " + version + " · Build " + build).waitFor();
        assert.equal((await page.evaluate(() => window.career.read())).ok, true);
        console.log("Verified packaged desktop, local renderer, settings and isolated career store.");
    } finally { await app.close(); }
} finally { await rm(dir, { recursive: true, force: true }); }
