/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Root
 * @description Index
 */

import { homeURL, type Command, type PageState, type TabAction } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { Menu, WebContentsView, type HandlerDetails, type Session } from "electron";
import { secureURL } from "./url.ts";

interface Page {
    view: WebContentsView;
    requested: string;
    status?: number;
    error?: string;
}

interface Tab {
    id: number;
    pages: Page[];
    title: string;
    host: string;
    icon?: string;
}

function isSignInPopup({ url, frameName, features }: HandlerDetails) {
    const { hostname, pathname } = new URL(url);
    if (["accounts.google.com", "login.microsoftonline.com", "appleid.apple.com"].includes(hostname)) return true;
    if (/(?:^|\/)(?:oauth2?|authorize|sso|sign-?in|login)(?:\/|$)/i.test(pathname)) return true;
    return /(?:popup|width|height)\b/i.test(features) && /auth|login|signin|sso/i.test(frameName);
}

export function createBrowserWorkspace(
    profile: Session,
    showView: (view: WebContentsView | undefined) => void,
    onState: (state: PageState) => void,
) {
    const tabs: Tab[] = [];
    let active: Tab | undefined;
    let visible: Page | undefined;
    let browsing = false;
    let disposed = false;

    function publish() {
        if (disposed || !active) return;
        const page = active.pages.at(-1)!;
        const contents = page.view.webContents;
        const history = contents.navigationHistory;
        onState({
            tabs: tabs.map(({ id, title, host, icon }) => ({ id, title, host, icon })),
            activeId: active.id, pageId: contents.id,
            url: contents.getURL() || page.requested, loading: contents.isLoadingMainFrame(),
            status: page.status, error: page.error,
            back: history.canGoBack(), forward: history.canGoForward(),
            popup: active.pages.length > 1,
        });
    }

    function display() {
        if (disposed) return;
        const next = browsing ? active?.pages.at(-1) : undefined;
        if (next !== visible) {
            visible = next;
            showView(next?.view);
        }
        publish();
    }

    function load(page: Page, url: string) {
        page.requested = url;
        const contents = page.view.webContents;
        void contents.loadURL(url).catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ERR_ABORTED" || contents.isDestroyed() || page.requested !== url) return;
            page.error = error.code ?? "Navigation failed";
            if (visible === page) publish();
        });
    }

    function open(url: string, background = false) {
        const view = new WebContentsView({ webPreferences: { ...isolatedPreferences, session: profile } });
        const page = attach(view, url, background);
        load(page, url);
        display();
    }

    function attach(view: WebContentsView, url: string, background: boolean, parent?: Tab): Page {
        const contents = view.webContents;
        const page: Page = { view, requested: url };
        const tab: Tab = parent ?? { id: contents.id, pages: [], title: "", host: new URL(url).hostname };
        tab.pages.push(page);
        if (!parent) {
            tabs.push(tab);
            if (!background || !active) active = tab;
        }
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
        contents.on("context-menu", (_event, params) => {
            const link = secureURL(params.linkURL);
            if (!link || visible !== page) return;
            Menu.buildFromTemplate([{
                label: "Open Link in New Tab",
                click: () => { if (!disposed && visible === page) open(link, true); },
            }]).popup();
        });
        contents.setWindowOpenHandler(details => {
            const { url, disposition } = details;
            if (page !== visible || tab.pages.length >= 6 || (!secureURL(url) && url !== "about:blank")) {
                page.error = "Popup blocked";
                refresh();
                return { action: "deny" };
            }
            const background = disposition === "background-tab";
            const popup = !background && isSignInPopup(details);
            return {
                action: "allow",
                outlivesOpener: !popup,
                createWindow(options) {
                    // Chromium owns the original navigation, including POST bodies and window.opener.
                    const child = new WebContentsView({
                        ...options,
                        webPreferences: { ...options.webPreferences, ...isolatedPreferences, session: profile },
                    });
                    attach(child, url, background, popup ? tab : undefined);
                    display();
                    return child.webContents;
                },
            };
        });
        if (!parent) {
            contents.on("page-title-updated", (_event, title) => {
                tab.title = title.trim().slice(0, 240);
                publish();
            });
            contents.on("page-favicon-updated", (_event, icons) => {
                tab.icon = icons.map(secureURL).find(Boolean);
                publish();
            });
        }
        contents.on("did-start-navigation", ({ url, isSameDocument, isMainFrame }) => {
            if (isMainFrame && !isSameDocument) {
                page.requested = url;
                page.error = undefined;
                page.status = undefined;
                refresh();
            }
        });
        contents.on("did-navigate", (_event, url, status) => {
            page.status = status;
            if (!parent) {
                tab.title = "";
                tab.host = new URL(url).hostname;
                tab.icon = undefined;
                publish();
            } else refresh();
        });
        contents.on("did-fail-load", (_event, code, message, _url, main) => {
            if (main && code !== -3) { page.error = message || String(code); refresh(); }
        });
        contents.on("render-process-gone", () => { page.error = "Page stopped. Reload to retry."; refresh(); });
        contents.on("did-navigate-in-page", refresh);
        contents.on("did-start-loading", refresh);
        contents.on("did-stop-loading", refresh);
        contents.on("destroyed", () => {
            if (disposed) return;
            const index = tabs.indexOf(tab);
            if (index < 0) return;
            tab.pages.splice(tab.pages.indexOf(page), 1);
            if (!parent) {
                tabs.splice(index, 1);
                if (active === tab) active = tabs[index] ?? tabs[index - 1];
                for (const popup of tab.pages) popup.view.webContents?.close();
            }
            if (!active) open(homeURL);
            else display();
        });
        return page;
    }

    function setBrowsing(value: boolean) {
        browsing = value;
        if (browsing && !active) open(homeURL);
        else display();
    }

    function tab(action: TabAction) {
        if (action.action === "new") return open(homeURL);
        const index = tabs.findIndex(item => item.id === action.id);
        if (index < 0) return;
        const target = tabs[index];
        switch (action.action) {
            case "select": active = target; display(); break;
            case "close": target.pages[0].view.webContents.close(); break;
            case "move": {
                const to = tabs.findIndex(item => item.id === action.target);
                if (to < 0 || to === index) return;
                tabs.splice(index, 1);
                tabs.splice(to, 0, target);
                publish();
                break;
            }
        }
    }

    function selectNumber(number: number) {
        const target = number === 9 ? tabs.at(-1) : tabs[number - 1];
        if (target) tab({ action: "select", id: target.id });
    }

    function navigate(input: string) {
        if (!visible || typeof input !== "string") return;
        const url = secureURL(input);
        if (url) load(visible, url);
    }

    function command(action: Command) {
        if (!visible) return;
        const contents = visible.view.webContents;
        switch (action) {
            case "home": load(visible, homeURL); break;
            case "back": contents.navigationHistory.goBack(); break;
            case "forward": contents.navigationHistory.goForward(); break;
            case "reload": contents.reload(); break;
            case "stop": contents.stop(); break;
            case "close": contents.close(); break;
        }
    }

    function close() {
        disposed = true;
        for (const tab of tabs) {
            for (const page of tab.pages.toReversed()) page.view.webContents?.close();
        }
    }

    return { setBrowsing, tab, selectNumber, navigate, command, close };
}
