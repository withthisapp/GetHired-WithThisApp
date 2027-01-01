/**
 * @author GetHired Contributors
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
import { _electron, type ElectronApplication, type Page } from "playwright";
import { checkAccounts, checkSignIn } from "./authentication.ts";
import { checkChat, checkProfile, checkSettings } from "./profile.ts";

function session(app: ElectronApplication, shell: Page, storage: boolean) {
    const open = (name: string) => shell.locator("aside").getByRole("button", { name, exact: true }).click();
    const current = (script: string) =>
        app.evaluate(({ BrowserWindow }, testScript) => {
            const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
            const child = view.children.at(-1) as Electron.WebContentsView | undefined;
            return (child ?? view).webContents.executeJavaScript(testScript, true);
        }, script);
    const action = (name: string) => shell.locator(".gh-bar").getByRole("button", { name, exact: true });
    const replace = (html: string) => current("document.body.innerHTML = " + JSON.stringify(html));
    return { app, shell, storage, open, current, action, replace };
}
export type Session = ReturnType<typeof session>;

async function checkTracker({ app, shell, open }: Session) {
    const saved = await shell.evaluate(() =>
        window.assistant.track({
            action: "save",
            source: {
                title: "Engineer",
                employer: "Example",
                location: "",
                url: "https://apply.example/job",
                description: "",
            },
        }),
    );
    assert.ok(saved.match);
    const applied = await shell.evaluate(
        (id) => window.assistant.track({ action: "edit", id, status: "Applied", resume: "Local CV" }),
        saved.match.id,
    );
    assert.ok("item" in applied);
    await open("Applications");
    const tracker = shell.locator(".at");
    const dialog = tracker.getByRole("dialog");
    await tracker.getByLabel("Search applications").fill("Engineer");
    await tracker.locator("td button").click();
    await dialog.getByRole("combobox", { name: "Status", exact: true }).selectOption("Interview");
    await dialog.getByLabel("Notes").fill("Recruiter call");
    await dialog.getByLabel("Follow up on").fill("2020-01-01");
    await dialog.getByText("Save changes").click();
    await dialog.getByText("Changes saved.").waitFor();
    const pdf = await app.evaluate(async ({ BrowserWindow }) =>
        (await BrowserWindow.getAllWindows()[0]!.webContents.printToPDF({})).toString("base64"),
    );
    const file = { name: "example.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf, "base64") };
    await dialog.locator("input[type=file]").setInputFiles(file);
    const commit = dialog.getByRole("button", { name: "Save PDF to this application" });
    await commit.waitFor();
    const before = await shell.evaluate((id) => window.assistant.track({ action: "pdf", id }), saved.match.id);
    assert.ok("bytes" in before && !before.bytes);
    await dialog.getByText("Read PDF text").click();
    await dialog
        .locator(".rv-reading")
        .getByText(/Engineer/)
        .first()
        .waitFor();
    await commit.click();
    await dialog.getByRole("button", { name: "View saved PDF" }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Replace saved PDF" }).count(), 0);
    await dialog.getByLabel("Close application").click();
    await tracker.getByText("1 follow-up due").click();
    await tracker.getByText("Board", { exact: true }).click();
    await tracker.locator("article select").selectOption("Offer");
    await tracker.getByText("Insights", { exact: true }).click();
    await tracker.getByText("Resume performance").waitFor();
    assert.equal(await tracker.locator("tbody td").nth(3).innerText(), "100%");
    assert.equal(await tracker.locator("tbody td").nth(5).innerText(), "100%");
}

const desktop = resolve("apps/desktop");
const executablePath = createRequire(join(desktop, "package.json"))("electron");
const profile = await mkdtemp(join(tmpdir(), "get-hired-smoke-"));

async function run(reopen: boolean) {
    const app = await _electron.launch({
        executablePath,
        args: ["--user-data-dir=" + profile, "--use-mock-keychain", resolve("scripts/testing/fixture.cjs")],
        timeout: 15000,
        chromiumSandbox: true,
    });
    try {
        const shell = await app.firstWindow({ timeout: 10000 });
        shell.setDefaultTimeout(6000);
        const storage = await app.evaluate(
            async ({ safeStorage }) =>
                (await safeStorage.isAsyncEncryptionAvailable()) &&
                (process.platform !== "linux" ||
                    !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend())),
        );
        const desktopSession = session(app, shell, storage);
        const { open, current } = desktopSession;
        const major = await app.evaluate(() => process.versions.chrome.split(".")[0]);
        const home = "https://www.linkedin.com/jobs/search";
        async function waitForPage(url: string) {
            await shell.waitForFunction(
                (testUrl) =>
                    document.querySelector<HTMLInputElement>(".address input")?.value === testUrl &&
                    document.querySelector('button[aria-label="Reload"]'),
                url,
            );
        }
        async function checkAgent() {
            const [request, agent] = await current(
                "[decodeURIComponent(document.body.dataset.agent), navigator.userAgent]",
            );
            assert.equal(request, agent);
            assert.ok(agent.includes("Chrome/" + major + ".0.0.0"));
            assert.doesNotMatch(agent, /Electron\/|GetHired\//);
            return agent;
        }
        const linkedIn = shell.getByRole("button", { name: "LinkedIn Jobs", exact: true });
        if (!reopen) {
            await linkedIn.click();
        }
        await waitForPage(home);
        if (!reopen) {
            assert.equal(await shell.evaluate(() => window.career.saveDetails({ city: "Madison" })), true);
            await shell.reload();
            await waitForPage(home);
            assert.equal((await shell.evaluate(() => window.career.readDetails()))?.city, "Madison");
        }
        const agent = await checkAgent();
        // The local shell's CSP requires a separately emitted image.
        await shell
            .getByRole("img", { name: "Get Hired with this app" })
            .evaluate((image: HTMLImageElement) => image.decode());
        await checkSettings(desktopSession, profile, reopen);
        await checkProfile(desktopSession, reopen);
        await open("Job search");
        await waitForPage(home);
        if (reopen) {
            assert.equal(await current("document.cookie"), "fixture=ok");
            assert.equal(await current('localStorage.getItem("example")'), "active");
            assert.equal((await shell.evaluate(() => window.career.readDetails()))?.city, "Madison");

            // Starting from a form with no description must not replace its live controls.
            const direct = "https://boards.greenhouse.io/example/jobs/42/apply?utm_source=example";
            await shell.evaluate((url) => void window.browser.tab({ action: "new", url }), direct);
            await waitForPage(direct);
            const values = await app.evaluate(async ({ webContents }, url) => {
                const form = webContents.getAllWebContents().find((page) => page.getURL() === url)!;
                return form.executeJavaScript(`new Promise(resolve => {
                    const city = document.querySelector("#city");
                    const draft = document.querySelector("#draft");
                    const finish = () => resolve([city.value, draft.value, location.href]);
                    if (city.value) finish();
                    else city.addEventListener("change", finish, {once:true});
                    setTimeout(finish, 6000);
                })`);
            }, direct);
            assert.deepEqual(values, ["Madison", "Unsent notes", direct]);
            // A document error changes the heading but must not erase the
            // selection receipt. Editing the actual control must clear it.
            const cityState = () =>
                shell.evaluate(async () => {
                    const result = await window.assistant.run({ action: "scan" });
                    if (result.kind !== "fields") {
                        return "busy";
                    }
                    return result.fields.find((f) => f.label === "City")?.unverified
                        ? "review"
                        : result.requiredComplete;
                });
            // The click precedes the two reads that verify the selection.
            const until = Date.now() + 5000;
            while (Date.now() < until && (await cityState()) !== 1) {
                await delay(120);
            }
            assert.equal(await cityState(), 1);
            const changeForm = (code: string) =>
                app.evaluate(
                    ({ webContents }, { url, script }) =>
                        webContents
                            .getAllWebContents()
                            .find((page) => page.getURL() === url)!
                            .executeJavaScript(script),
                    { url: direct, script: code },
                );
            await changeForm('document.body.insertAdjacentHTML("beforeend","<h2>Error</h2>")');
            assert.equal(await cityState(), 1);
            await changeForm('document.querySelector("#city").dispatchEvent(new Event("input"))');
            assert.equal(await cityState(), "review");
            // A stale renderer cannot keep running after the applicant revokes Apply.
            const access = await shell.evaluate(async () => {
                const context = await window.assistant.run({ action: "detect" });
                if (context.kind !== "context" || !context.automaticJobId) {
                    throw new Error("Expected a verified automatic job");
                }
                const prefs = await window.career.preferences();
                const scan = async (id?: string) => (await window.assistant.run({ action: "scan" }, id)).kind;
                const job = context.automaticJobId;
                const results = [await scan(job), await scan("0".repeat(64))];
                for (const autonomy of ["prepare", "manual"] as const) {
                    await window.career.savePreferences({ ...prefs, autonomy });
                    results.push(await scan(job), await scan());
                }
                return results;
            });
            assert.deepEqual(access, ["fields", "error", "error", "fields", "error", "fields"]);
            return;
        }
        const shortcut = (key: string) =>
            app.evaluate(({ BrowserWindow }, testKey) => {
                const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
                const modifier = process.platform === "darwin" ? "meta" : "control";
                const child = view.children.at(-1) as Electron.WebContentsView | undefined;
                const page = (child ?? view).webContents;
                page.focus();
                for (const type of ["keyDown", "keyUp"] as const) {
                    page.sendInputEvent({ type, keyCode: testKey, modifiers: [modifier] });
                }
            }, key);
        await shortcut("L");
        await shell.waitForFunction(() => {
            const input = document.activeElement;
            return (
                input instanceof HTMLInputElement &&
                input.value.length > 0 &&
                input.selectionStart === 0 &&
                input.selectionEnd === input.value.length
            );
        });
        for (const name of ["Collapse sidebar", "Expand sidebar"]) {
            const toggle = shell.getByRole("button", { name });
            await toggle.click();
            await toggle.waitFor({ state: "hidden" });
            const area = await shell.locator(".gh-viewport").boundingBox();
            assert.ok(area);
            // The renderer reports the new layout to the main process asynchronously.
            const bounds = () =>
                app.evaluate(({ BrowserWindow }) =>
                    BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1)!.getBounds(),
                );
            for (let attempt = 0; attempt < 50 && (await bounds()).x !== area.x; attempt++) {
                await delay(20);
            }
            assert.deepEqual(await bounds(), area);
        }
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
        await checkSignIn(desktopSession);
        await checkTracker(desktopSession);
        await checkAccounts(desktopSession);
        await open("Job search");
        await waitForPage(home);
        assert.equal(await answer(), "draft");
        const tabs = shell.getByRole("navigation", { name: "Open tabs" });
        const employer = tabs.getByRole("button", { name: "Employer application", exact: true });
        const search = tabs.getByRole("button", { name: "Job search", exact: true });
        await employer.locator("img").evaluate((image: HTMLImageElement) => image.decode());
        await employer.dragTo(search);
        await shell.waitForFunction(
            () => document.querySelector(".gh-tab-link")?.getAttribute("aria-label") === "Employer application",
        );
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
        const link = shell.getByLabel("Open a link or ask Profile Agent");
        await checkChat(desktopSession);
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

async function verify(reopen: boolean) {
    let failure: Error | undefined;
    try {
        await run(reopen);
    } catch (error) {
        failure = error instanceof Error ? error : new Error("Electron smoke test failed", { cause: error });
    }
    const mainError = await readFile(join(profile, "smoke-error.log"), "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
            return undefined;
        }
        throw error;
    });
    if (mainError) {
        throw new Error(mainError, { cause: failure });
    }

    if (failure) {
        throw failure;
    }
}

try {
    await verify(false);
    await verify(true);
    console.log(
        "Verified browser isolation, navigation, accounts, settings, local resume review, tracker and restart persistence.",
    );
} finally {
    await rm(profile, { recursive: true, force: true });
}
