/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Root
 * @description Index
 */

import { sites, type Command, type PageState, type Site } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { WebContentsView, type Session } from "electron";
import { secureURL } from "./url.ts";

interface Page {
    view: WebContentsView;
    requested: string;
    status?: number;
    error?: string;
}

export function createBrowserWorkspace(
    profile: Session,
    showView: (view: WebContentsView | undefined) => void,
    onState: (state: PageState) => void,
) {
    let disposed = false;
    const tabs = new Map<Site, Page[]>();
    let active: Site | null = null;
    let visible: Page | undefined;

    function publish() {
        if (disposed) return;
        const contents = visible?.view.webContents;
        const history = contents?.navigationHistory;
        onState({
            site: active, url: contents?.getURL() || visible?.requested || "",
            loading: contents?.isLoadingMainFrame() ?? false,
            status: visible?.status, error: visible?.error,
            back: history?.canGoBack() ?? false, forward: history?.canGoForward() ?? false,
            popup: !!active && (tabs.get(active)?.length ?? 0) > 1,
        });
    }

    function display() {
        if (disposed) return;
        const next = active ? tabs.get(active)?.at(-1) : undefined;
        if (next !== visible) {
            visible = next;
            showView(next?.view);
        }
        publish();
    }

    function load(page: Page, url: string) {
        page.requested = url;
        void page.view.webContents.loadURL(url).catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ERR_ABORTED" || page.view.webContents.isDestroyed()) return;
            page.error = error.code ?? "Navigation failed";
            if (visible === page) publish();
        });
    }

    function attach(site: Site, view: WebContentsView): Page {
        const page: Page = { view, requested: "" };
        const stack = tabs.get(site) ?? [];
        stack.push(page);
        tabs.set(site, stack);
        const contents = view.webContents;
        const refresh = () => { if (visible === page) publish(); };
        const block = () => {
            page.error = "Only HTTPS links are supported";
            refresh();
        };
        contents.on("will-navigate", event => {
            if (!secureURL(event.url)) { event.preventDefault(); block(); }
        });
        contents.on("will-redirect", event => {
            if (event.isMainFrame && !secureURL(event.url)) { event.preventDefault(); block(); }
        });
        contents.setWindowOpenHandler(({ url }) => {
            if (page !== visible || stack.length >= 6 || (!secureURL(url) && url !== "about:blank")) {
                page.error = "Popup blocked";
                refresh();
                return { action: "deny" };
            }
            return {
                action: "allow",
                createWindow(options) {
                    const child = new WebContentsView({
                        ...options,
                        webPreferences: { ...options.webPreferences, ...isolatedPreferences, session: contents.session },
                    });
                    attach(site, child);
                    display();
                    return child.webContents;
                },
            };
        });
        contents.on("did-start-navigation", ({ url, isSameDocument, isMainFrame }) => {
            if (isMainFrame && !isSameDocument) {
                page.requested = url;
                page.error = undefined;
                page.status = undefined;
                refresh();
            }
        });
        contents.on("did-navigate", (_event, _url, status) => { page.status = status; refresh(); });
        contents.on("did-fail-load", (_event, code, message, _url, main) => {
            if (main && code !== -3) { page.error = message || String(code); refresh(); }
        });
        contents.on("render-process-gone", () => { page.error = "Page stopped. Reload to retry."; refresh(); });
        contents.on("did-navigate-in-page", refresh);
        contents.on("did-start-loading", refresh);
        contents.on("did-stop-loading", refresh);
        contents.on("destroyed", () => {
            stack.splice(stack.indexOf(page), 1);
            if (!stack.length) {
                tabs.delete(site);
                if (active === site) active = null;
            }
            display();
        });
        return page;
    }

    function select(site: Site | null) {
        const target = sites.find(entry => entry.name === site);
        if (site !== null && !target) return;
        active = site;
        if (site && target && !tabs.has(site)) {
            const view = new WebContentsView({ webPreferences: { ...isolatedPreferences, session: profile } });
            load(attach(site, view), target.url);
        }
        display();
    }

    function navigate(input: string) {
        if (!visible || typeof input !== "string") return;
        const url = secureURL(input);
        if (url) load(visible, url);
    }

    function command(action: Command) {
        if (!visible || !active) return;
        const contents = visible.view.webContents;
        switch (action) {
            case "home": load(visible, sites.find(entry => entry.name === active)!.url); break;
            case "back": contents.navigationHistory.goBack(); break;
            case "forward": contents.navigationHistory.goForward(); break;
            case "reload": contents.reload(); break;
            case "stop": contents.stop(); break;
            case "close": if (tabs.get(active)!.length > 1) contents.close(); break;
        }
    }

    function close() {
        disposed = true;
        for (const page of [...tabs.values()].flat()) page.view.webContents.close();
    }

    return { select, navigate, command, publish, close };
}
