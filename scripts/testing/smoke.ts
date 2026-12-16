/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Smoke
 */

import { strict as assert } from "node:assert";
import { mkdtemp, rm } from "node:fs/promises";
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
        await forms.selectOption("Pass");
        const privileges = await current(`
            document.cookie = "fixture=ok; Path=/; Secure; SameSite=Lax; Max-Age=600";
            localStorage.setItem("example", "active");
            document.querySelector("#answer").value = "draft";
            [typeof window.browser, typeof window.require, typeof window.process]
        `);
        assert.deepEqual(privileges, ["undefined", "undefined", "undefined"]);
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
    console.log("Verified desktop UA, notification denial, page isolation, address focus, sidebar resizing, site switching, popup return and restart persistence.");
} finally {
    await rm(profile, { recursive: true, force: true });
}
