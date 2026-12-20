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
import { checkApplication, checkFields } from "./forms.ts";
import { checkControls } from "./controls.ts";
import { benchmark } from "./benchmark/runner.ts";
import { checkChat, checkProfile, checkSettings } from "./profile.ts";

function session(app: ElectronApplication, shell: Page, storage: boolean) {
    const open = (name: string) => shell.locator("aside").getByRole("button", { name, exact: true }).click();
    const current = (script: string) =>
        app.evaluate(({ BrowserWindow }, testScript) => {
            const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
            const child = view.children.at(-1) as Electron.WebContentsView | undefined;
            return (child ?? view).webContents.executeJavaScript(testScript, true);
        }, script);
    const panel = shell.getByRole("region", { name: "Application assistant" });
    const action = (name: string) => shell.locator(".gh-bar").getByRole("button", { name, exact: true });
    const replace = (html: string) => current("document.body.innerHTML = " + JSON.stringify(html));
    return { app, shell, storage, open, current, panel, action, replace };
}
export type Session = ReturnType<typeof session>;

const desktop = resolve("apps/desktop");
const controlsOnly = process.argv.includes("--controls");
const benchmarkOnly = process.argv.includes("--benchmark");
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
        if (benchmarkOnly) {
            await benchmark(desktopSession, process.argv.includes("--live-luna"), waitForPage);
            return;
        }
        if (controlsOnly) {
            await checkControls(desktopSession);
            return;
        }
        if (!reopen) {
            await shell.evaluate(
                () => void localStorage.setItem("assistant-contact-v1", JSON.stringify({ city: "Madison" })),
            );
            await shell.reload();
            await waitForPage(home);
            await shell.waitForFunction(() => localStorage.getItem("assistant-contact-v1") === null);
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
            assert.equal((await shell.evaluate(() => window.career.readDetails()))?.city, "Chicago");
            const posting = "https://example.myworkdayjobs.com/job/Engineer_R42";
            await shell.evaluate((url) => void window.browser.tab({ action: "new", url }), posting);
            assert.equal((await shell.evaluate(() => window.career.preferences())).applyOnOpen, true);
            await waitForPage(posting + "/apply/applyManually");
            await desktopSession.panel.getByText("1 required answer", { exact: true }).waitFor();
            await desktopSession.panel.getByLabel("Email", { exact: true }).filter({ visible: true }).waitFor();
            assert.equal(await current("document.querySelector('input').value"), "Chicago");
            await desktopSession.replace(
                '<main><div data-automation-id="progressBar"><div data-automation-id="progressBarActiveStep">current step 1 of 5</div></div>' +
                    '<div data-automation-id="jobApplicationPage"><h2>My Information</h2><input aria-label="City" value="Chicago">' +
                    '<input type="checkbox" name="preferredCheck" aria-required="false"></div>' +
                    '<button data-automation-id="pageFooterNextButton">Next</button></main>',
            );
            const step = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(step.kind === "fields" && step.next, JSON.stringify(step));
            await current('document.querySelector("main button").setAttribute("form", "application")');
            const unsafe = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(unsafe.kind === "fields" && !unsafe.next);
            await current(`document.querySelector("main button").removeAttribute("form");
                document.querySelector("[data-automation-id=jobApplicationPage]").replaceChildren()`);
            const loading = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(loading.kind === "fields" && !loading.next && !loading.fields.length);
            await current(`
                document.querySelector("[data-automation-id=jobApplicationPage]").innerHTML =
                    '<section data-automation-id="formField-">Upload a file*<div data-automation-id="attachments-FileUpload">' +
                    '<input type="file" multiple style="display:none" data-automation-id="file-upload-input-ref">' +
                    '<button type="button" data-automation-id="select-files" id="resumeAttachments--attachments">Select files</button></div></section>'`);
            const upload = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(upload.kind === "fields" && upload.resume && upload.resumeRequired && !upload.next);
            await current('document.querySelector("section").insertAdjacentHTML("beforeend", "<h3>Alerts Found</h3>")');
            const rejected = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(rejected.kind === "fields" && rejected.step === upload.step && !rejected.next);
            await current('document.querySelector("section h3").outerHTML = "<span>Resume.pdf</span>"');
            const attached = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(attached.kind === "fields" && attached.resumeAttached && !attached.resume);
            await current(`document.querySelector("section").insertAdjacentHTML("beforeend",
                '<div role="alert" data-automation-id="ariaLiveMessage">Resume.pdf: Successfully Uploaded!</div>')`);
            const receipt = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(receipt.kind === "fields" && receipt.resumeAttached && receipt.next);
            await current(`document.querySelector('[role=alert]').textContent = "Resume.pdf: Upload failed"`);
            const failure = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(failure.kind === "fields" && !failure.resumeAttached && !failure.next);
            await current(`document.querySelector('section').innerHTML =
                '<fieldset><legend>Teaching language*</legend>' +
                '<button type="button" aria-haspopup="listbox" id="primaryQuestionnaire--123" aria-label=" Select One Required">Select One</button></fieldset>'`);
            await current(`document.querySelector("section").insertAdjacentHTML("afterend",
                '<section data-automation-id="formField-group"><legend>Current employment*</legend>' +
                '<fieldset id="primaryQuestionnaire--group" data-automation-id="1-CheckboxGroup" aria-required="true">' +
                '<input type="checkbox"><input type="checkbox"></fieldset></section>')`);
            const questionnaire = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(
                questionnaire.kind === "fields" &&
                    questionnaire.fields.length === 2 &&
                    !questionnaire.next &&
                    questionnaire.fields.some(
                        (f) => f.label === "Teaching language" && f.required && f.questionnaire,
                    ) &&
                    questionnaire.fields.some((f) => f.label === "Current employment" && f.required && f.siteOnly),
                JSON.stringify(questionnaire),
            );
            const records = (await shell.evaluate(() => window.assistant.track({ action: "list" }))).records!;
            assert.equal(records.filter((row) => row.url === posting && row.status === "Applying").length, 1);
            return;
        }
        const shortcut = (key: string) =>
            app.evaluate(({ BrowserWindow }, testKey) => {
                const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
                const modifier = process.platform === "darwin" ? "meta" : "control";
                view.webContents.focus();
                for (const type of ["keyDown", "keyUp"] as const) {
                    view.webContents.sendInputEvent({ type, keyCode: testKey, modifiers: [modifier] });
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
        await checkFields(desktopSession);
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
        await checkApplication(desktopSession);
        await checkControls(desktopSession);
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
    if (!controlsOnly && !benchmarkOnly) {
        await verify(true);
        console.log(
            "Verified sign-in isolation, application detection, panel drafts, field review and revalidation, desktop UA, notification denial, page isolation, address focus, sidebar resizing, Environment shortcuts, tab reordering, tab shortcuts, independent drafts, same-window and sign-in popup return, BYOK settings, contact migration, resume consent, profile review, usage statistics, career profile review and restart persistence.",
        );
    }
} finally {
    await rm(profile, { recursive: true, force: true });
}
