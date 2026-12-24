/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Overview
 */

import { session, WebContentsView, type WebContents, type OnBeforeRequestListenerDetails } from "electron";
import { setTimeout as delay } from "node:timers/promises";
import { configureBrowserPermissions, isolatedPreferences } from "@get-hired/browser-permissions";
import { inspectPage } from "./page.ts";
import type { readPosting } from "./page/posting.ts";

const targets = new Map<number, string>();

function publicRead(request: OnBeforeRequestListenerDetails) {
    const route = request.webContentsId && targets.get(request.webContentsId);
    if (!route) {
        return false;
    }
    const url = new URL(request.url);
    if (url.protocol !== "https:" || url.username || url.password) {
        return false;
    }
    if (request.resourceType === "mainFrame") {
        return request.method === "GET" && request.url === route;
    }
    if (
        ["script", "stylesheet", "font"].includes(request.resourceType) ||
        (url.pathname.endsWith("/manifest.json") && request.resourceType === "other")
    ) {
        return request.method === "GET";
    }
    if (!["xhr", "other"].includes(request.resourceType) || url.origin !== new URL(route).origin) {
        return false;
    }
    if (request.method === "GET") {
        return true;
    }
    // Ashby's client reads the public posting through two named GraphQL queries.
    if (
        url.origin !== "https://jobs.ashbyhq.com" ||
        url.pathname !== "/api/non-user-graphql" ||
        request.method !== "POST" ||
        !Array.isArray(request.uploadData) ||
        request.uploadData.length !== 1
    ) {
        return false;
    }
    const op = url.searchParams.get("op");
    if (!op || !/^(ApiJobPosting|ApiOrganizationFromHostedJobsPageName)$/.test(op)) {
        return false;
    }
    try {
        const body = JSON.parse(request.uploadData[0]!.bytes.toString());
        return body?.operationName === op && typeof body.query === "string" && !/\bmutation\b/i.test(body.query);
    } catch {
        return false;
    }
}

function publicSession() {
    const profile = session.fromPartition("public-overviews", { cache: false });
    configureBrowserPermissions(profile);
    profile.webRequest.onBeforeRequest((request, done) => void done({ cancel: !publicRead(request) }));
    profile.webRequest.onBeforeSendHeaders(({ requestHeaders }, done) => {
        for (const name of Object.keys(requestHeaders)) {
            if (/^(cookie|authorization|referer)$/i.test(name)) {
                delete requestHeaders[name];
            }
        }
        done({ requestHeaders });
    });
    return profile;
}

let profile: ReturnType<typeof publicSession> | undefined;

// Keep the live form (including file inputs) mounted. Only this disposable
// document navigates. It has no preload, applicant session or agent tools.
export async function readOverview(
    page: WebContents,
    route: string,
    form: string,
): Promise<ReturnType<typeof readPosting>> {
    const operation = { action: "overview", route, form } as const;
    const source = await inspectPage(page, operation);
    if (!source?.document) {
        return null;
    }
    const view = new WebContentsView({
        webPreferences: { ...isolatedPreferences, session: (profile ??= publicSession()), disableDialogs: true },
    });
    view.setBounds({ x: 0, y: 0, width: 1100, height: 800 });
    const reader = view.webContents;
    const id = reader.id;
    targets.set(id, route);
    reader.setAudioMuted(true);
    reader.setWindowOpenHandler(() => ({ action: "deny" }));
    reader.on("will-redirect", (event) => void event.preventDefault());
    reader.on("will-navigate", (event) => void event.preventDefault());
    const close = () => {
        if (!reader.isDestroyed()) {
            reader.close();
        }
    };
    const timeout = setTimeout(close, 10000);
    page.once("destroyed", close);
    try {
        await reader.loadURL(route);
        let previous: string | undefined;
        while (!reader.isDestroyed() && !page.isDestroyed() && page.getURL() === form && reader.getURL() === route) {
            if (!reader.isLoadingMainFrame()) {
                const result = await inspectPage(reader, operation);
                const posting = result?.posting;
                if (posting && posting.description === previous) {
                    const current = await inspectPage(page, operation);
                    if (
                        current?.document !== source.document ||
                        current.title !== source.title ||
                        (source.title && source.title !== posting.title) ||
                        (source.pageTitle &&
                            (source.pageTitle !== result.pageTitle || current.pageTitle !== source.pageTitle))
                    ) {
                        return null;
                    }
                    return posting;
                }
                previous = posting?.description;
            }
            await delay(200);
        }
        return null;
    } finally {
        clearTimeout(timeout);
        page.off("destroyed", close);
        targets.delete(id);
        close();
    }
}
