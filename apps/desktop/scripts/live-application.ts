/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Live Application
 */

import { app, safeStorage, type Session, type WebContents } from "electron";
import { readFileSync, realpathSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { configureBrowserEnvironment } from "@get-hired/browser-environment";
import { configureBrowserPermissions } from "@get-hired/browser-permissions";
import { getBrowserSession } from "@get-hired/browser-session";
import { createSettingsStore } from "@get-hired/agent-settings/store";
import { openCareerStore } from "@get-hired/career-storage";
import { trackingOnly } from "@get-hired/career-application/route";
import type { Result } from "@get-hired/agent-assistant";
import { createDesktopWindow } from "../src/main/window.ts";
import { inspectPage } from "../src/main/page.ts";
import { seed } from "./live-profile.ts";

const development = process.env.LIVE_KEY === "development";
app.setName(development ? "Get Hired Development" : "Get Hired live check");
app.enableSandbox();
// Keep all three native views drawable when another window covers this check.
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.on("web-contents-created", (_, page) => void page.setBackgroundThrottling(false));

function preventSubmission() {
    function block(event: Event) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }
    window.addEventListener("submit", block, true);
    window.addEventListener(
        "keydown",
        (e) => {
            if (e.key === "Enter") {
                block(e);
            }
        },
        true,
    );
    window.addEventListener(
        "click",
        (e) => {
            const button = e.target instanceof Element && e.target.closest("button,input[type=submit],[role=button]");
            if (
                button &&
                (button.matches("input[type=submit],button[type=submit]") ||
                    /submit|finish|send application/i.test(button.textContent))
            ) {
                block(e);
            }
        },
        true,
    );
}

// Fail closed for new write endpoints, including any new GraphQL mutations.
function guard(site: Session, target: URL) {
    const files: number[] = [];
    let guarded: WebContents | undefined;
    app.on("web-contents-created", (_, page) => {
        if (page.session !== site) {
            return;
        }
        page.on("will-navigate", (e) => void e.preventDefault());
        page.on("dom-ready", () => {
            if (page.getURL() === target.href) {
                void page
                    .executeJavaScriptInIsolatedWorld(1090, [{ code: "(" + preventSubmission.toString() + ")()" }])
                    .then(() => {
                        guarded = page;
                    })
                    .catch(() => void app.exit(2));
            }
        });
    });
    const fileEndpoint = (url: URL) =>
        (target.hostname === "jobs.lever.co" &&
            url.origin === target.origin &&
            /\/(?:parseResume|parse-resume|resume|parse|upload)(?:\/|$)/i.test(url.pathname)) ||
        (target.hostname === "jobs.ashbyhq.com" &&
            /^ashbyhq-[a-z0-9-]*uploaded-files[a-z0-9-]*\.s3\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname));
    site.webRequest.onBeforeRequest((request, done) => {
        const url = new URL(request.url);
        const read = ["GET", "HEAD", "OPTIONS"].includes(request.method);
        if (!read && (url.pathname === target.pathname || /submit|createJobApplication/i.test(url.pathname))) {
            done({ cancel: true });
            return;
        }
        let allow = read;
        if (request.resourceType === "mainFrame") {
            allow = read && url.href === target.href;
        } else if (!read && url.protocol === "https:" && request.method === "POST") {
            if (
                url.origin === target.origin &&
                url.hostname === "jobs.ashbyhq.com" &&
                url.pathname === "/api/non-user-graphql"
            ) {
                const op = url.searchParams.get("op") ?? "";
                const bytes =
                    Array.isArray(request.uploadData) &&
                    request.uploadData.length === 1 &&
                    request.uploadData[0]?.bytes;
                const payload = bytes && bytes.toString();
                const operation = payload && payload.match(/"operationName"\s*:\s*"(\w+)"/)?.[1];
                allow =
                    !!payload &&
                    op === operation &&
                    ((/^Api(JobPosting|OrganizationFromHostedJobsPageName|AutocompleteGeoLocation)$/.test(op) &&
                        !/\bmutation\s/i.test(payload)) ||
                        (guarded !== undefined &&
                            /^Api\w*(?:Upload|File)\w*$/.test(op) &&
                            !/submit|createJobApplication|applyToJob/i.test(payload)));
                if (!allow && /^\w+$/.test(op)) {
                    console.log("Blocked operation", op);
                }
            } else if (guarded && fileEndpoint(url)) {
                allow = true;
            } else if (url.origin === target.origin && url.pathname.startsWith("/cdn-cgi/")) {
                allow = true;
            } else if (url.origin === target.origin) {
                console.log("Blocked site write", url.pathname.replace(/[0-9a-f-]{16,}/gi, "…").slice(0, 90));
            }
        }
        done({ cancel: !allow });
    });
    site.webRequest.onCompleted((request) => {
        if (request.method === "POST" && fileEndpoint(new URL(request.url))) {
            files.push(request.statusCode);
        }
    });
    return { files, ready: () => !!guarded && !guarded.isDestroyed() && guarded.getURL() === target.href };
}

async function capture(page: WebContents, path: string) {
    for (let retry = 0; retry < 3; retry++) {
        page.invalidate();
        await delay(350);
        const image = await page.capturePage(undefined, { stayAwake: true }).catch(() => undefined);
        if (image && !image.isEmpty()) {
            await writeFile(path, image.toPNG());
            return;
        }
    }
    throw new Error("No display surface available for " + path);
}
async function screenshot(page: WebContents, dir: string) {
    // Native views may not expose a full-document compositor surface.
    // Preserve each original viewport and a little overlap for long forms.
    for (let i = 0; i < 16; i++) {
        const last = await page.executeJavaScriptInIsolatedWorld(1090, [
            {
                code:
                    "scrollTo({top:" +
                    i +
                    "*Math.max(1,innerHeight-70),behavior:'instant'});scrollY+innerHeight>=document.documentElement.scrollHeight-1",
            },
        ]);
        await capture(page, join(dir, "form-" + (i + 1) + ".png"));
        if (last) {
            break;
        }
    }
}

async function check() {
    const href = process.env.FORM_URL ?? "";
    const limit = Number(process.env.LIVE_REQUESTS ?? 12);
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 12 ||
        !/^https:\/\/(?:jobs\.lever\.co\/[\w.-]+\/[a-f\d-]{36}\/apply|jobs\.ashbyhq\.com\/[\w.-]+\/[a-f\d-]{36}\/application)$/.test(
            href.split("?")[0]!,
        ) ||
        href.includes("#") ||
        !trackingOnly(new URL(href).searchParams)
    ) {
        throw new Error("Expected a public Lever or Ashby application URL and a limit of 1 to 12 requests.");
    }
    const target = new URL(href);
    const folder = realpathSync(app.getPath("userData"));
    if (
        folder !== realpathSync(process.env.LIVE_PROFILE ?? "") ||
        !folder.startsWith(join(realpathSync(tmpdir()), "get-hired-live-"))
    ) {
        throw new Error("Expected an isolated profile.");
    }
    configureBrowserEnvironment(app);
    const site = getBrowserSession();
    configureBrowserPermissions(site);
    const control = guard(site, target);
    const store = openCareerStore(join(folder, "career.sqlite"));
    try {
        seed(store, target.hostname === "jobs.ashbyhq.com");
    } finally {
        store.close();
    }
    const apiKey = development
        ? await createSettingsStore(join(app.getPath("appData"), "Get Hired Development"), safeStorage).getKey()
        : readFileSync(0, "utf8").trim();
    if (!apiKey) {
        throw new Error("No test key available.");
    }
    const transport = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.hostname === "api.openai.com") {
            if (!control.ready() || requests >= limit) {
                throw new Error("Test limit reached or page changed.");
            }
            console.log("OpenAI request", ++requests, "of", limit);
        }
        return transport(input, init);
    };
    const { win, active, settings, getUsage } = createDesktopWindow(site);
    win.setSize(1320, 966);
    win.show();
    const shell = win.webContents;
    if ((await settings({ action: "session", input: { apiKey } })).state !== "session") {
        throw new Error("Cannot start isolated session.");
    }
    const dir = await mkdtemp(join(tmpdir(), "get-hired-results-"));
    console.log("Evidence", dir);
    const deadline = Date.now() + 200000;
    while (!(await shell.executeJavaScript("!!document.querySelector('aside')"))) {
        if (Date.now() > deadline) {
            throw new Error("Workspace timeout.");
        }
        await delay(200);
    }
    await capture(shell, join(dir, "workspace.png"));
    await shell.executeJavaScript("window.browser.tab({action:'new',url:" + JSON.stringify(href) + "})");
    let stable = 0;
    let previous = "";
    while (Date.now() < deadline) {
        await delay(500);
        const page = active();
        const bar = win.contentView.children.find(
            (view) => view.getVisible() && "webContents" in view && view.webContents !== page,
        );
        if (!page || !control.ready() || page.getURL() !== href || !bar || !("webContents" in bar)) {
            continue;
        }
        const indicator = bar.webContents as WebContents;
        const title = await indicator.executeJavaScript("document.querySelector('#title')?.textContent");
        if (!title) {
            continue;
        }
        if (title !== previous) {
            console.log("Indicator", title);
            previous = title;
            stable = 0;
        }
        if (
            !/^(?:\d+ left|Check form|Step checked|Ready to review|Review letter|Paused|Needs attention)$/.test(
                title,
            ) ||
            ++stable < 12
        ) {
            continue;
        }
        const scan = (await inspectPage(page, { action: "scan" })) as Extract<Result, { kind: "fields" }> | null;
        if (!scan?.platform || scan.frame || page.getURL() !== href) {
            throw new Error("The form changed.");
        }
        const files = await page.executeJavaScriptInIsolatedWorld(1090, [
            {
                code: "Array.from(document.querySelectorAll('input[type=file]')).flatMap(input=>Array.from(input.files).map(file=>file.name))",
            },
        ]);
        const usage = getUsage()
            .summary(0)
            .map(({ feature, requests: count, failed }) => ({ feature, count, failed }));
        const locationSelected = await page.executeJavaScriptInIsolatedWorld(1090, [
            {
                code: "document.querySelector('input[name=selectedLocation]') ? !!document.querySelector('input[name=selectedLocation]').value : null",
            },
        ]);
        const remaining = scan.fields.filter((f) => f.required || f.unverified).map((f) => f.label);
        if (scan.resumeRequired && (scan.resume || scan.resumeStatus === "review")) {
            remaining.unshift("Resume");
        }
        const initial = {
            site: target.hostname,
            requests,
            usage,
            files,
            locationSelected,
            uploadResponses: control.files,
            resume: scan.resumeStatus,
            letter: scan.letterStatus,
            blocked: scan.blocked,
            manualWrites: 0,
            automaticRequired:
                (scan.requiredComplete ?? 0) +
                Number(!!scan.resumeRequired && !!scan.resumeStatus && scan.resumeStatus !== "review"),
            remainingRequired:
                scan.fields.filter((f) => f.required).length +
                Number(!!scan.resumeRequired && (!!scan.resume || scan.resumeStatus === "review")),
            remaining,
            unverified: scan.fields.filter((f) => f.unverified).length,
        };
        console.log(JSON.stringify(initial));
        await writeFile(join(dir, "results.json"), JSON.stringify(initial, null, 2));
        const siteView = win.contentView.children.find((v) => "webContents" in v && v.webContents === page);
        if (!siteView?.getVisible()) {
            throw new Error("Application is no longer visible.");
        }
        const before = siteView.getBounds();
        const failures: string[] = [];
        const save = async (work: Promise<void>) =>
            work.catch((e: unknown) => {
                failures.push(e instanceof Error ? e.message : "Capture failed");
            });
        await save(screenshot(page, dir));
        await save(capture(indicator, join(dir, "indicator.png")));
        await indicator.executeJavaScript("document.querySelector('#summary').click()");
        for (let i = 0; i < 30; i++) {
            await delay(100);
            if (await indicator.executeJavaScript("!document.querySelector('#details').hidden")) {
                break;
            }
        }
        await indicator.executeJavaScript("document.querySelector('#details').click()");
        for (let i = 0; i < 30; i++) {
            await delay(180);
            if (await shell.executeJavaScript("!!document.querySelector('.ga-step')")) {
                break;
            }
        }
        const details = await shell.executeJavaScript(
            "Array.from(document.querySelectorAll('.ga-step details p')).map(p=>p.textContent).filter(s=>/field writes verified|^Step ·/.test(s))",
        );
        await save(capture(shell, join(dir, "details.png")));
        await shell.executeJavaScript("document.querySelector('.ga-header button')?.click()");
        for (let i = 0; i < 30 && !siteView.getVisible(); i++) {
            await delay(100);
        }
        const after = siteView.getBounds();
        const sameBounds =
            siteView.getVisible() &&
            before.x === after.x &&
            before.y === after.y &&
            before.width === after.width &&
            before.height === after.height;
        const report = { ...initial, details, sameBounds, failures, originalUrl: page.getURL() === href };
        console.log("Autofill details", details);
        await writeFile(join(dir, "results.json"), JSON.stringify(report, null, 2));
        if (failures.length) {
            throw new Error(failures.join(", "));
        }
        if (
            !sameBounds ||
            !requests ||
            !usage.length ||
            !scan.final ||
            scan.resume ||
            scan.fields.some((f) => f.letter) ||
            scan.resumeStatus === "review" ||
            scan.letterStatus === "review" ||
            !details.some((line: string) => line.includes("field writes verified"))
        ) {
            throw new Error("Check the incomplete run in the evidence directory.");
        }
        return;
    }
    throw new Error("No stable application result within the time limit.");
}
app.whenReady()
    .then(check)
    .then(() => void app.exit(0))
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : "Live application check failed.");
        app.exit(1);
    });
