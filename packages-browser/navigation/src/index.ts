/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Root
 * @description Index
 */

import type { Command, LocalScreen, PageState, TabAction, TabInfo, WorkspaceState } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { Menu, WebContentsView, type HandlerDetails, type Session } from "electron";
import { openPreferences } from "./preferences.ts";
import { restorableURL, secureURL, signInURL } from "./url.ts";

interface Page {
    view: WebContentsView;
    requested: string;
    status?: number;
    error?: string;
}

interface Tab extends TabInfo {
    pages: Page[];
    restore?: string;
}

function isSignInPopup({ url, frameName, features }: HandlerDetails) {
    return signInURL(new URL(url)) || /(?:popup|width|height)\b/i.test(features) && /auth|login|signin|sso/i.test(frameName);
}

export function createBrowserWorkspace(
    profile: Session,
    showView: (view: WebContentsView | undefined) => void,
    onState: (state: WorkspaceState) => void,
    preferencesFile: string,
) {
    const preferences = openPreferences(preferencesFile);
    const { initial } = preferences;
    let nextId = 1;
    let nextJourney = 1;
    const tabs: Tab[] = initial?.urls.map(url => ({ ...createTab(url), restore: url })) ?? [];
    let active: Tab | undefined = initial && tabs[initial.active];
    let screen: WorkspaceState["screen"] = initial?.screen ?? "Environment";
    let collapsed = initial?.collapsed ?? false;
    let visible: Page | undefined;
    let disposed = false;

    function createTab(url: string): Tab {
        return { id: nextId++, journey: nextJourney++, pages: [], title: "", host: new URL(url).hostname };
    }

    function remember() {
        if (disposed) return;
        const saved = tabs.filter(tab => tab.restore);
        const index = active ? saved.indexOf(active) : -1;
        preferences.save({
            screen: screen === "Browser" && index < 0 ? "Environment" : screen,
            collapsed, urls: saved.map(tab => tab.restore!), active: index,
        });
    }

    function currentPage(): PageState | undefined {
        if (!active || !visible) return;
        const contents = visible.view.webContents;
        const history = contents.navigationHistory;
        return {
            activeId: active.id, journey: active.journey, pageId: contents.id,
            url: contents.getURL() || visible.requested, loading: contents.isLoadingMainFrame(),
            status: visible.status, error: visible.error,
            back: history.canGoBack(), forward: history.canGoForward(),
            popup: active.pages.length > 1,
        };
    }

    function publish() {
        if (disposed) return;
        onState({
            screen, collapsed, page: currentPage(),
            tabs: tabs.map(({ id, title, host, icon, journey, openerJourney }) => ({ id, title, host, icon, journey, openerJourney })),
        });
    }

    function display() {
        if (disposed) return;
        // Restored tabs make no network requests until selected.
        if (screen === "Browser" && active?.restore && !active.pages.length) {
            start(active, active.restore);
        }
        const next = screen === "Browser" ? active?.pages.at(-1) : undefined;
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

    function start(tab: Tab, url: string) {
        const view = new WebContentsView({ webPreferences: { ...isolatedPreferences, session: profile } });
        load(attach(view, url, tab), url);
    }

    function add(url: string, background: boolean, opener?: Tab) {
        const tab = createTab(url);
        tab.openerJourney = opener?.journey;
        tabs.push(tab);
        if (!background) {
            active = tab;
            screen = "Browser";
        }
        return tab;
    }

    function open(url: string, background = false, opener?: Tab) {
        const tab = add(url, background, opener);
        tab.restore = restorableURL(url);
        remember();
        start(tab, url);
        display();
    }

    function remove(tab: Tab) {
        const index = tabs.indexOf(tab);
        if (index < 0) return;
        tabs.splice(index, 1);
        if (active === tab) active = tabs[index] ?? tabs[index - 1];
        if (!active && screen === "Browser") screen = "Environment";
        for (const popup of tab.pages) popup.view.webContents?.close();
        remember();
        display();
    }

    function attach(view: WebContentsView, url: string, tab: Tab, popup = false): Page {
        const contents = view.webContents;
        const page: Page = { view, requested: url };
        tab.pages.push(page);
        const refresh = () => { if (visible === page) publish(); };
        const rememberURL = (url: string) => {
            const next = restorableURL(url);
            if (next === tab.restore) return;
            tab.restore = next;
            remember();
        };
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
                click: () => { if (!disposed && visible === page) open(link, true, tab); },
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
                    attach(child, url, popup ? tab : add(url, background, tab), popup);
                    display();
                    return child.webContents;
                },
            };
        });
        if (!popup) {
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
            if (!popup) {
                rememberURL(url);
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
        contents.on("did-navigate-in-page", (_event, url, main) => {
            if (main && !popup) rememberURL(url);
            refresh();
        });
        contents.on("did-start-loading", refresh);
        contents.on("did-stop-loading", refresh);
        contents.on("destroyed", () => {
            if (disposed || !tabs.includes(tab)) return;
            tab.pages.splice(tab.pages.indexOf(page), 1);
            if (!popup) remove(tab);
            else display();
        });
        return page;
    }

    function show(value: LocalScreen) {
        if (value !== "Environment" && value !== "Career profile" && value !== "Resumes" && value !== "Settings" && value !== "Applications" && value !== "Background tasks") return;
        screen = value;
        remember();
        display();
    }

    function toggleSidebar() {
        collapsed = !collapsed;
        remember();
        publish();
    }

    function tab(action: TabAction) {
        if (action.action === "new") {
            const url = typeof action.url === "string" && secureURL(action.url);
            if (url) open(url);
            return;
        }
        const index = tabs.findIndex(item => item.id === action.id);
        if (index < 0) return;
        const target = tabs[index];
        switch (action.action) {
            case "select":
                active = target;
                screen = "Browser";
                remember();
                display();
                break;
            case "close":
                if (target.pages.length) target.pages[0].view.webContents.close();
                else remove(target);
                break;
            case "move": {
                const to = tabs.findIndex(item => item.id === action.target);
                if (to < 0 || to === index) return;
                tabs.splice(index, 1);
                tabs.splice(to, 0, target);
                remember();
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
        if (url) {
            if (active && active.pages.length === 1) {
                active.journey = nextJourney++;
                active.openerJourney = undefined;
            }
            load(visible, url);
        }
    }

    function command(action: Command) {
        if (!visible) return;
        const contents = visible.view.webContents;
        switch (action) {
            case "back": contents.navigationHistory.goBack(); break;
            case "forward": contents.navigationHistory.goForward(); break;
            case "reload": contents.reload(); break;
            case "stop": contents.stop(); break;
            case "close": contents.close(); break;
        }
    }

    function close() {
        disposed = true;
        preferences.close();
        for (const tab of tabs) {
            for (const page of tab.pages.toReversed()) page.view.webContents?.close();
        }
    }

    return {
        // Do not wake restored tabs or inspect sign-in popup stacks.
        loadedPages: () => tabs.flatMap(tab => {
            const page = tab.pages[0];
            if (tab.pages.length !== 1 || !page || page.error || (page.status ?? 0) >= 400) return [];
            const contents = page.view.webContents;
            return contents && !contents.isDestroyed() && !contents.isLoadingMainFrame() ?
                [{ tab: tab.id, contents }] : [];
        }),
        display, show, inEnvironment: () => screen === "Environment", toggleSidebar,
        readShortcuts: preferences.readShortcuts, saveShortcuts: preferences.saveShortcuts,
        tab, selectNumber, navigate, command, close,
    };
}
