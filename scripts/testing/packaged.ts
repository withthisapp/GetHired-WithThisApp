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
let binary;
if (process.platform === "darwin") {
    binary = (process.arch === "arm64" ? "mac-arm64" : "mac") + "/Get Hired.app/Contents/MacOS/Get Hired";
} else if (process.platform === "win32") {
    binary = "win-unpacked/Get Hired.exe";
} else {
    binary = "linux-unpacked/get-hired";
}
const dir = await mkdtemp(join(await realpath(tmpdir()), "get-hired-package-"));
try {
    await writeFile(join(dir, "updates.json"), JSON.stringify({ automatic: false }));
    const app = await _electron.launch({
        executablePath: resolve("apps/desktop/dist/release", binary),
        args: ["--user-data-dir=" + dir, "--use-mock-keychain", "--password-store=basic"],
        chromiumSandbox: true,
        timeout: 20000,
    });
    try {
        const page = await app.firstWindow({ timeout: 15000 });
        assert.deepEqual(
            await app.evaluate(({ app: testApp }) => [
                testApp.isPackaged,
                testApp.getName(),
                testApp.getVersion(),
                testApp.getPath("userData"),
            ]),
            [true, "Get Hired", version, dir],
        );
        await page.waitForURL(/^file:/);
        await page.locator("aside").getByRole("button", { name: "Settings", exact: true }).click();
        await page.getByRole("heading", { name: "About & updates" }).waitFor();
        await page.getByText("Get Hired · Version " + version + " · Build " + build).waitFor();
        // A packager can silently omit a native executable or a font. Use
        // a fresh profile so no preexisting TeX cache can mask a missing file.
        const added = await page.evaluate(async () => {
            const result = await window.career.read();
            if (!result.ok) {
                return false;
            }
            return (
                await window.career.update({
                    revision: result.profile.revision,
                    change: {
                        action: "addExperience",
                        fields: {
                            kind: "work",
                            title: "Engineer #1",
                            organization: "研发 & Example 10%",
                            start: "",
                            end: "",
                        },
                    },
                })
            ).ok;
        });
        assert.ok(added);
        await page.reload();
        await page.locator("aside").getByRole("button", { name: "Resumes", exact: true }).click();
        await page.getByText(/PDF proof · Text verified/).waitFor({ timeout: 30000 });
        console.log("Verified packaged desktop, local renderer, settings, isolated career store and offline PDF text.");
    } finally {
        await app.close();
    }
} finally {
    await rm(dir, { recursive: true, force: true });
}
