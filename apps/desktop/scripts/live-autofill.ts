/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Live Autofill
 */

import { app, BrowserWindow, session, type WebContents } from "electron";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { configureBrowserEnvironment } from "@get-hired/browser-environment";
import { configureBrowserPermissions, isolatedPreferences } from "@get-hired/browser-permissions";
import { fieldPolicy, type Field } from "@get-hired/career-application";
import { flowInput, matchFields, planApplication } from "@get-hired/agent-assistant/service";
import { inspectPage } from "../src/main/page.ts";
import { applicationSite, recoverPosting } from "../src/main/postings.ts";
import { applicationRoute } from "@get-hired/career-application/route";

app.setName("Get Hired live check");
app.enableSandbox();

async function check() {
    if (!process.env.FORM_URL || !URL.canParse(process.env.FORM_URL)) {
        throw new Error("Provide a public application URL in FORM_URL.");
    }
    const url = new URL(process.env.FORM_URL);
    if (!applicationSite(url.href) || url.username || url.password || url.port || url.search || url.hash) {
        throw new Error("Use a public HTTPS application URL without parameters on a supported job board.");
    }
    configureBrowserEnvironment(app);
    const profile = session.fromPartition("live-autofill");
    configureBrowserPermissions(profile);
    const window = new BrowserWindow({
        show: false,
        webPreferences: { ...isolatedPreferences, session: profile },
    });
    const page = window.webContents;
    page.setWindowOpenHandler(() => ({ action: "deny" }));
    page.on("will-navigate", (event) => void event.preventDefault());
    page.on("will-redirect", (event) => void event.preventDefault());
    console.log("Reading public application on", url.hostname);
    await page.loadURL(url.href);
    const { scan, observed } = await readForm(page, url);
    const route = applicationRoute(url.href);
    const posting = observed.posting || (route && route !== url.href && (await recoverPosting(page, url.href)));
    const fields: Field[] = scan.fields;
    const eligible = fields.filter((f) => fieldPolicy(f).allowMatch).slice(0, 8);
    console.log(scan.platform, fields.length, "empty controls, posting found", !!posting);
    if (!posting && route && ["jobs.ashbyhq.com", "jobs.lever.co"].includes(url.hostname)) {
        throw new Error("Could not verify the job linked to the application.");
    }
    const key = readFileSync(0, "utf8").trim();
    if (!key) {
        throw new Error("Missing test key.");
    }
    let requests = 0;
    const client: Parameters<typeof matchFields>[0] = {
        key,
        signal: AbortSignal.timeout(120000),
        async beforeRequest() {
            if (++requests > 2 || page.getURL() !== url.href) {
                throw new Error("Request limit reached or form changed.");
            }
        },
        record(event) {
            console.log(event.feature, event.model, event.outcome, event.status, event.duration + " ms");
        },
    };
    const plan = await planApplication(
        client,
        flowInput("fill_fields", {
            tools: ["questions"],
            platform: scan.platform,
            fields,
            job: !!posting,
            upload: !!scan.resume,
            progress: scan.progress,
            history: !!scan.add.length || fields.some((field) => !!field.section),
            guest: scan.guest,
            final: scan.final,
        }),
    );
    if (plan.action !== "fill_fields") {
        throw new Error("Review model decision: " + plan.action);
    }
    if ((await inspectPage(page, { action: "scan" }))?.token !== scan.token) {
        throw new Error("Form changed during planning.");
    }
    const result = await matchFields(client, eligible);
    if (!requests || (await inspectPage(page, { action: "scan" }))?.token !== scan.token) {
        throw new Error("No live request or form changed during assessment.");
    }
    console.log("Plan", plan.action, "requests", requests);
    for (const { id, label } of eligible) {
        const mapping = result.matches[id];
        console.log(
            label.slice(0, 90),
            typeof mapping === "string" ? mapping : "Review",
            result.decisions?.[id]?.confidence,
        );
    }
}

async function readForm(page: WebContents, url: URL) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
        if (page.isLoadingMainFrame() || page.getURL() !== url.href) {
            await delay(250);
            continue;
        }
        const observed = await inspectPage(page, { action: "observe", force: true });
        if (observed?.kind === "application" && !observed.frame) {
            const scan = await inspectPage(page, { action: "scan" });
            if (scan?.fields?.length && !scan.frame && scan.platform && page.getURL() === url.href) {
                return { observed, scan };
            }
        }
        await delay(250);
    }
    throw new Error("No supported top-level application found.");
}

app.whenReady()
    .then(check)
    .then(() => void app.exit(0))
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : "Could not verify live autofill.");
        app.exit(1);
    });
