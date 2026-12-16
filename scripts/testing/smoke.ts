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
        executablePath, args: ["--user-data-dir=" + profile, resolve("scripts/testing/fixture.cjs")], timeout: 15000,
        chromiumSandbox: true,
    });
    try {
        const shell = await app.firstWindow({ timeout: 10000 });
        shell.setDefaultTimeout(6000);
        const open = (name: string) => shell.locator("aside").getByRole("button", { name, exact: true }).click();
        const major = await app.evaluate(() => process.versions.chrome.split(".")[0]);
        const home = "https://www.linkedin.com/jobs/search";
        async function waitForPage(url: string) {
            await shell.waitForFunction(url =>
                document.querySelector<HTMLInputElement>(".address input")?.value === url &&
                document.querySelector('button[aria-label="Reload"]'), url);
        }
        const current = (script: string) => app.evaluate(({ BrowserWindow }, script) => {
            const view = BrowserWindow.getAllWindows()[0].contentView.children.at(-1) as Electron.WebContentsView;
            return view.webContents.executeJavaScript(script, true);
        }, script);
        async function checkAgent() {
            const [request, agent] = await current("[decodeURIComponent(document.body.dataset.agent), navigator.userAgent]");
            assert.equal(request, agent);
            assert.ok(agent.includes("Chrome/" + major + ".0.0.0"));
            assert.doesNotMatch(agent, /Electron\/|GetHired\//);
            return agent;
        }
        const linkedIn = shell.getByRole("button", { name: "LinkedIn Jobs", exact: true });
        if (!reopen) await linkedIn.click();
        await waitForPage(home);
        if (!reopen) {
            await shell.evaluate(() => localStorage.setItem("assistant-contact-v1", JSON.stringify({ city: "Madison" })));
            await shell.reload();
            await waitForPage(home);
            await shell.waitForFunction(() => localStorage.getItem("assistant-contact-v1") === null);
        }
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
        const usage = shell.getByRole("region", { name: "AI usage" });
        if (storage && reopen) {
            await usage.getByLabel("Usage period").selectOption({ label: "All time" });
            await usage.getByText("gpt-6-luna").waitFor();
            await usage.getByText("Import resume").waitFor();
            await usage.getByText("3 successful", { exact: false }).waitFor();
            await usage.getByText("380", { exact: true }).waitFor();
        } else {
            await usage.getByText("No AI requests recorded for this period.").waitFor();
        }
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
            await shell.getByRole("button", { name: "Import resume" }).click();
            const text = "Engineer | Example\n- Built a queue.";
            await shell.locator("input[type=file]").setInputFiles({
                name: "private.md", mimeType: "text/markdown", buffer: Buffer.from(text + "\nprivate@example.com"),
            });
            const consent = shell.getByRole("checkbox", { name: /I agree to send/ });
            const send = shell.getByRole("button", { name: "Send to OpenAI for review" });
            await consent.check();
            await shell.locator(".cp-import textarea").fill(text);
            assert.equal(await consent.isChecked(), false);
            assert.equal(await send.isDisabled(), true);
            if (storage) {
                await app.evaluate((_, text) => {
                    globalThis.fetch = async (_url, init) => {
                        const body = JSON.parse(String(init?.body));
                        if (body.input !== JSON.stringify([{ page: 1, text }]) ||
                            /private\.md|private@example|Private note/.test(String(init?.body))) throw new Error("Unexpected input");
                        const args = { contacts: [], skills: [], experiences: [{
                            fields: { title: "Engineer", organization: "Example", start: "", end: "" },
                            page: 1, quote: "Engineer | Example", bullets: [{ statement: "Built a queue.", page: 1, tags: [] }],
                        }] };
                        return Response.json({ status: "completed", usage: { input_tokens: 20, output_tokens: 10 },
                            output: [{ type: "function_call", name: "propose_profile_change", arguments: JSON.stringify(args) }] });
                    };
                }, text);
                await consent.check();
                await send.click();
            } else await shell.getByRole("button", { name: "Review locally" }).click();
            await shell.getByRole("button", { name: "Review later" }).click();
            await shell.getByText("1 of 1 confirmed").waitFor();
        } else {
            await shell.getByText("My recollection · Private note").waitFor();
            await shell.getByRole("button", { name: "Review import" }).click();
            await shell.getByRole("checkbox", { name: /Built a queue/ }).check();
            await shell.getByRole("button", { name: "Confirm & import (1)" }).click();
            await shell.getByText("2 of 2 confirmed").waitFor();
            await shell.getByText("Existing resume · private.md").waitFor();
            await shell.getByRole("button", { name: "Resume preview" }).click();
            await shell.getByLabel("Filter by tag").selectOption({ label: "Teamwork" });
            await shell.getByText(statement, { exact: true }).waitFor();
            assert.equal(await shell.getByText("Private note").count(), 0);
        }
        await open("Job search");
        await waitForPage(home);
        if (reopen) {
            assert.equal(await current("document.cookie"), "fixture=ok");
            assert.equal(await current('localStorage.getItem("example")'), "active");
            assert.deepEqual((await shell.evaluate(() => window.career.readDetails()))?.city, "Chicago");
            return;
        }
        const shortcut = (key: string) => app.evaluate(({ BrowserWindow }, key) => {
            const view = BrowserWindow.getAllWindows()[0].contentView.children.at(-1) as Electron.WebContentsView;
            const modifier = process.platform === "darwin" ? "meta" : "control";
            view.webContents.focus();
            for (const type of ["keyDown", "keyUp"] as const) {
                view.webContents.sendInputEvent({ type, keyCode: key, modifiers: [modifier] });
            }
        }, key);
        await shortcut("L");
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
        assert.equal(await city.inputValue(), "Madison");
        await panel.getByRole("button", { name: "My details" }).click();
        const savedCity = panel.getByLabel("City", { exact: true }).filter({ visible: true });
        await savedCity.fill("Chicago");
        await savedCity.press("Enter");
        await panel.getByText("Contact details saved on this device.").waitFor();
        assert.equal(await city.inputValue(), "Chicago");
        assert.equal(await shell.evaluate(() => localStorage.getItem("assistant-contact-v1")), null);
        if (storage) {
            await app.evaluate(() => {
                globalThis.fetch = async url => String(url).endsWith("/decisions") ?
                    Response.json({ answers: [], usage: { input_tokens: 100, output_tokens: 0 } }) :
                    Response.json({ status: "completed", usage: { input_tokens: 200, output_tokens: 50 },
                        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({
                            title: "Engineer", requirements: [{ text: "Redis", required: true, sources: [], question: "" }], bullets: [],
                        }) }] }] });
            });
            const analysis = await shell.evaluate(() => window.assistant.run({ action: "analyze", text: "Redis" }));
            assert.equal(analysis.kind, "report");
        }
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
        const privileges = await current(`
            document.cookie = "fixture=ok; Path=/; Secure; SameSite=Lax; Max-Age=600";
            localStorage.setItem("example", "active");
            document.querySelector("#answer").value = "draft";
            [typeof window.browser, typeof window.career, typeof window.aiSettings, typeof window.assistant, typeof window.require, typeof window.process]
        `);
        assert.deepEqual(privileges, ["undefined", "undefined", "undefined", "undefined", "undefined", "undefined"]);
        assert.equal(await current("Notification.requestPermission()"), "denied");
        const answer = () => current('document.querySelector("#answer").value');
        await current('document.querySelector("a").click()');
        await waitForPage("https://apply.example/form");
        assert.equal(await checkAgent(), agent);
        await current('document.querySelector("#answer").value = "application draft"');
        await open("Settings");
        await shell.getByLabel("Website address").waitFor({ state: "hidden" });
        await open("Job search");
        await waitForPage(home);
        assert.equal(await answer(), "draft");
        const tabs = shell.getByRole("navigation", { name: "Open tabs" });
        const employer = tabs.getByRole("button", { name: "Employer application", exact: true });
        const search = tabs.getByRole("button", { name: "Job search", exact: true });
        await employer.locator("img").evaluate((image: HTMLImageElement) => image.decode());
        await employer.dragTo(search);
        await shell.waitForFunction(() => document.querySelector(".gh-tab-link")?.getAttribute("aria-label") === "Employer application");
        await shortcut("1");
        await waitForPage("https://apply.example/form");
        assert.equal(await answer(), "application draft");
        await current('window.open("https://www.linkedin.com/oauth/authorize", "login", "popup,width=500"); void 0');
        await waitForPage("https://www.linkedin.com/oauth/authorize");
        assert.equal(await checkAgent(), agent);
        assert.equal(await current("document.cookie"), "fixture=ok");
        await shell.getByRole("button", { name: "Close popup" }).click();
        await waitForPage("https://apply.example/form");
        assert.equal(await answer(), "application draft");
        await open("Close Job search");
        await search.waitFor({ state: "detached" });
        assert.equal(await answer(), "application draft");
        await shortcut("T");
        const link = shell.getByLabel("Open a job link");
        await link.fill(home);
        await link.press("Enter");
        await waitForPage(home);
        await shortcut("1");
        await waitForPage("https://apply.example/form");
        await shortcut("W");
        await waitForPage(home);
        assert.equal(await answer(), "");
        await current('document.querySelector("a").target = "_self"; document.querySelector("a").click()');
        await waitForPage("https://apply.example/form");
        await shell.getByRole("button", { name: "Back", exact: true }).click();
        await waitForPage(home);
        await shell.getByRole("button", { name: "Forward", exact: true }).click();
        await waitForPage("https://apply.example/form");
        await shell.getByRole("button", { name: "Environment", exact: true }).click();
        await linkedIn.click();
        await waitForPage(home);
    } finally {
        await app.close();
    }
}

try {
    await run(false);
    await run(true);
    console.log("Verified field review and revalidation, desktop UA, notification denial, page isolation, address focus, sidebar resizing, Environment shortcuts, tab reordering, tab shortcuts, independent drafts, same-window and sign-in popup return, BYOK settings, contact migration, resume consent, profile review, usage statistics, career profile review and restart persistence.");
} finally {
    await rm(profile, { recursive: true, force: true });
}
