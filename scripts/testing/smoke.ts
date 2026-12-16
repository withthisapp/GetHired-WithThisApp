/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Smoke
 */

import { strict as assert } from "node:assert";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { _electron } from "playwright";

const desktop = resolve("apps/desktop");
const executablePath = createRequire(join(desktop, "package.json"))("electron");
const profile = await mkdtemp(join(tmpdir(), "get-hired-smoke-"));

async function run(reopen: boolean) {
    const app = await _electron.launch({
        executablePath, args: ["--user-data-dir=" + profile, desktop], timeout: 15000,
        chromiumSandbox: true,
    });
    try {
        const shell = await app.firstWindow({ timeout: 10000 });
        shell.setDefaultTimeout(6000);
        const open = (name: string) => shell.locator("aside").getByRole("button", { name }).click();
        const major = await app.evaluate(({ session }) => {
            const sites = session.fromPartition("persist:applications");
            sites.protocol.handle("https", request => {
                const agent = encodeURIComponent(request.headers.get("user-agent") ?? "");
                const body = '<input id="answer"><a href="https://apply.example/form" target="_blank">Apply</a>';
                return new Response('<body data-agent="' + agent + '">' + body, {
                    headers: { "content-type": "text/html" },
                });
            });
            return process.versions.chrome.split(".")[0];
        });
        const current = (script: string) => app.evaluate(({ BrowserWindow }, script) => {
            const view = BrowserWindow.getAllWindows()[0].contentView.children.at(-1) as Electron.WebContentsView;
            return view.webContents.executeJavaScript(script, true);
        }, script);
        async function checkAgent() {
            await shell.getByText("HTTP 200").waitFor();
            const [request, agent] = await current("[decodeURIComponent(document.body.dataset.agent), navigator.userAgent]");
            assert.equal(request, agent);
            assert.ok(agent.includes("Chrome/" + major + ".0.0.0"));
            assert.doesNotMatch(agent, /Electron\/|GetHired\//);
            return agent;
        }
        await open("LinkedIn");
        const agent = await checkAgent();
        // The local shell's CSP requires a separately emitted image.
        await shell.getByRole("img", { name: "Get Hired with this app" })
            .evaluate((image: HTMLImageElement) => image.decode());
        await open("Settings");
        const fixtureKey = "synthetic-key-for-isolated-smoke";
        const key = shell.getByLabel("API key", { exact: true });
        await shell.getByText(/GPT-6\.2 Sol with medium reasoning effort/).waitFor();
        assert.equal(await shell.getByLabel("Model ID").count(), 0);
        const storage = await app.evaluate(async ({ safeStorage }) => await safeStorage.isAsyncEncryptionAvailable() &&
            (process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend())));
        if (!storage) {
            await shell.getByText("Storage unavailable", { exact: true }).waitFor();
            assert.equal(await key.count(), 0);
        } else if (!reopen) {
            await key.fill(fixtureKey);
            await shell.getByRole("button", { name: "Save key" }).click();
            await shell.getByText("Key saved", { exact: true }).waitFor();
            assert.equal(await key.inputValue(), "");
            assert.ok(!(await readFile(join(profile, "openai.enc"))).includes(fixtureKey));
        } else {
            await shell.getByText("Key saved", { exact: true }).waitFor();
            assert.equal(await key.inputValue(), "");
            assert.deepEqual(await shell.evaluate(() => window.aiSettings.read()), { state: "configured" });
            await shell.getByRole("button", { name: "Remove key" }).click();
            await shell.getByRole("button", { name: "Confirm removal" }).click();
            await shell.getByText("No key saved", { exact: true }).waitFor();
            await assert.rejects(readFile(join(profile, "openai.enc")), { code: "ENOENT" });
        }
        await open("Career profile");
        const statement = "Designed a cache with a teammate.";
        if (!reopen) {
            await shell.getByLabel("Role or project").fill("Engineer");
            await shell.getByLabel("Organization").fill("Example");
            await shell.getByRole("button", { name: "Save experience" }).click();
            await shell.getByRole("button", { name: "Add bullet" }).click();
            await shell.getByLabel("Bullet point").fill(statement);
            await shell.getByLabel("Technology", { exact: true }).fill("Redis");
            await shell.getByLabel("Skill", { exact: true }).fill("Cache design");
            await shell.getByLabel("Competency", { exact: true }).fill("Teamwork，teamwork");
            await shell.getByLabel("Source reference").fill("Private note");
            await shell.getByRole("button", { name: "Save bullet" }).click();
            await shell.getByRole("button", { name: "Confirm bullet" }).click();
            await shell.getByText("1 of 1 confirmed").waitFor();
        } else {
            await shell.getByText("My recollection · Private note").waitFor();
            await shell.getByRole("button", { name: "Resume preview" }).click();
            await shell.getByLabel("Filter by tag").selectOption({ label: "Teamwork" });
            await shell.getByText(statement, { exact: true }).waitFor();
            assert.equal(await shell.getByText("Private note").count(), 0);
        }
        await open("LinkedIn");
        await shell.getByText("HTTP 200").waitFor();
        const forms = shell.getByLabel("LinkedIn Forms");
        if (reopen) {
            assert.equal(await forms.inputValue(), "Pass");
            assert.equal(await current("document.cookie"), "fixture=ok");
            assert.equal(await current('localStorage.getItem("example")'), "active");
            return;
        }
        await app.evaluate(({ BrowserWindow }) => {
            const view = BrowserWindow.getAllWindows()[0].contentView.children.at(-1) as Electron.WebContentsView;
            const modifier = process.platform === "darwin" ? "meta" : "control";
            view.webContents.focus();
            for (const type of ["keyDown", "keyUp"] as const) {
                view.webContents.sendInputEvent({ type, keyCode: "L", modifiers: [modifier] });
            }
        });
        await shell.waitForFunction(() => {
            const input = document.activeElement;
            return input instanceof HTMLInputElement && input.value.length > 0 &&
                input.selectionStart === 0 && input.selectionEnd === input.value.length;
        });
        for (const name of ["Collapse sidebar", "Expand sidebar"]) {
            const toggle = shell.getByRole("button", { name });
            await toggle.click();
            await toggle.waitFor({ state: "hidden" });
            const area = await shell.locator(".gh-viewport").boundingBox();
            assert.ok(area);
            // The renderer reports the new layout to the main process asynchronously.
            const bounds = () => app.evaluate(({ BrowserWindow }) =>
                BrowserWindow.getAllWindows()[0].contentView.children.at(-1)!.getBounds());
            for (let attempt = 0; attempt < 50 && (await bounds()).x !== area.x; attempt++) await delay(20);
            assert.deepEqual(await bounds(), area);
        }
        await current(`
            document.querySelector("#answer").setAttribute("aria-label", "City");
            document.body.insertAdjacentHTML("beforeend", '<input type="password" aria-label="Password"><input type="hidden" aria-label="Token">');
        `);
        const assistant = shell.getByRole("button", { name: "Assistant", exact: true });
        await assistant.click();
        const panel = shell.getByRole("region", { name: "Application assistant" });
        const city = panel.getByRole("textbox", { name: "City", exact: true });
        await city.waitFor();
        const snapshot = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(snapshot.kind === "fields");
        assert.equal(snapshot.fields.length, 1);
        const fieldId = snapshot.fields[0].id;
        await current('document.querySelector("#answer").replaceWith(document.querySelector("#answer").cloneNode())');
        const stale = await shell.evaluate(id => window.assistant.run({ action: "fill", id, value: "Stale" }), fieldId);
        assert.equal(stale.kind, "error");
        await shell.locator('[id="' + fieldId + '"]').waitFor({ state: "detached" });
        await city.fill("Chicago");
        assert.equal(await current('document.querySelector("#answer").value'), "");
        await panel.getByRole("button", { name: "Fill field" }).click();
        await panel.getByText("Field filled.", { exact: false }).waitFor();
        assert.equal(await current('document.querySelector("#answer").value'), "Chicago");
        await assistant.click();
        await forms.selectOption("Pass");
        const privileges = await current(`
            document.cookie = "fixture=ok; Path=/; Secure; SameSite=Lax; Max-Age=600";
            localStorage.setItem("example", "active");
            document.querySelector("#answer").value = "draft";
            [typeof window.browser, typeof window.career, typeof window.aiSettings, typeof window.assistant, typeof window.require, typeof window.process]
        `);
        assert.deepEqual(privileges, ["undefined", "undefined", "undefined", "undefined", "undefined", "undefined"]);
        assert.equal(await current("Notification.requestPermission()"), "denied");
        await open("Indeed");
        await shell.getByText("HTTP 200").waitFor();
        await open("LinkedIn");
        const answer = () => current('document.querySelector("#answer").value');
        assert.equal(await answer(), "draft");
        await current('document.querySelector("a").click()');
        await shell.waitForFunction(() => document.querySelector<HTMLInputElement>(".address input")?.value === "https://apply.example/form");
        assert.equal(await checkAgent(), agent);
        await current('location.href = "https://www.linkedin.com/callback"');
        await shell.waitForFunction(() => document.querySelector<HTMLInputElement>(".address input")?.value === "https://www.linkedin.com/callback");
        assert.equal(await checkAgent(), agent);
        assert.equal(await current("document.cookie"), "fixture=ok");
        await shell.getByRole("button", { name: "Close popup" }).click();
        await shell.waitForFunction(() => document.querySelector<HTMLInputElement>(".address input")?.value === "https://www.linkedin.com/jobs/");
        assert.equal(await answer(), "draft");
    } finally {
        await app.close();
    }
}

try {
    await run(false);
    await run(true);
    console.log("Verified field review and revalidation, desktop UA, notification denial, page isolation, address focus, sidebar resizing, site switching, popup return, BYOK settings, career profile review and restart persistence.");
} finally {
    await rm(profile, { recursive: true, force: true });
}
