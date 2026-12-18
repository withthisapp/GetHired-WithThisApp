/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Root
 * @description Index
 */

import type { Command, LocalScreen, TabAction, WorkspaceState } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { WebContentsView, type Session } from "electron";
import { openPreferences } from "./preferences.ts";
import { restorableURL, secureURL } from "./url.ts";

import { createPageHandler, type Tab, type Page } from "./pages.ts";

import { liveContents, loadPage, loadedPages, pageCommand } from "./contents.ts";
import { restorableSession, workspaceState } from "./session.ts";
export { liveContents } from "./contents.ts";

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
    const tabs: Tab[] = initial?.urls.map((url) => ({ ...createTab(url), restore: url })) ?? [];
    let active: Tab | undefined = initial && tabs[initial.active];
    let screen: WorkspaceState["screen"] = initial?.screen ?? "Environment";
    let collapsed = initial?.collapsed ?? false;
    let visible: Page | undefined;
    let disposed = false;

    const attach = createPageHandler(profile, {
        publish,
        display,
        remember,
        remove,
        open,
        add,
        isVisible: (page) => visible === page && !disposed,
        hasTab: (tab) => !disposed && tabs.includes(tab),
    });
    function createTab(url: string): Tab {
        return { id: nextId++, journey: nextJourney++, pages: [], title: "", host: new URL(url).hostname };
    }

    function remember() {
        if (disposed) {
            return;
        }

        preferences.save(restorableSession(tabs, active, screen, collapsed));
    }

    function publish() {
        if (disposed) {
            return;
        }

        onState(workspaceState(tabs, active, visible, screen, collapsed));
    }

    function display() {
        if (disposed) {
            return;
        }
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
        loadPage(page, url, () => {
            if (visible === page) {
                publish();
            }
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
        if (index < 0) {
            return;
        }
        tabs.splice(index, 1);
        if (active === tab) {
            active = tabs[index] ?? tabs[index - 1];
        }
        if (!active && screen === "Browser") {
            screen = "Environment";
        }
        for (const popup of tab.pages) {
            liveContents(popup.view)?.close();
        }
        remember();
        display();
    }

    function show(value: LocalScreen) {
        if (
            !["Environment", "Career profile", "Resumes", "Settings", "Applications", "Background tasks"].includes(
                value,
            )
        ) {
            return;
        }
        screen = value;
        remember();
        display();
    }

    function toggleSidebar() {
        collapsed = !collapsed;
        remember();
        publish();
    }

    function handleTab(action: TabAction) {
        if (action.action === "new") {
            const url = typeof action.url === "string" && secureURL(action.url);
            if (url) {
                open(url);
            }
            return;
        }
        const index = tabs.findIndex((item) => item.id === action.id);
        const target = tabs[index];
        if (!target) {
            return;
        }
        switch (action.action) {
            case "select":
                active = target;
                screen = "Browser";
                remember();
                display();
                break;
            case "close":
                if (target.pages[0]) {
                    liveContents(target.pages[0].view)?.close();
                } else {
                    remove(target);
                }
                break;
            case "move": {
                const to = tabs.findIndex((item) => item.id === action.target);
                if (to < 0 || to === index) {
                    return;
                }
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
        if (target) {
            handleTab({ action: "select", id: target.id });
        }
    }

    function navigate(input: string) {
        if (!visible || typeof input !== "string") {
            return;
        }
        const url = secureURL(input);
        if (url) {
            if (active && active.pages.length === 1) {
                active.journey = nextJourney++;
                active.openerJourney = undefined;
            }
            load(visible, url);
        }
    }

    function close() {
        disposed = true;
        preferences.close();
        for (const tab of tabs) {
            for (const page of tab.pages.toReversed()) {
                liveContents(page.view)?.close();
            }
        }
    }

    return {
        loadedPages: () => loadedPages(tabs),
        display,
        show,
        inEnvironment: () => screen === "Environment",
        toggleSidebar,
        readShortcuts: preferences.readShortcuts,
        saveShortcuts: preferences.saveShortcuts,
        tab: handleTab,
        selectNumber,
        navigate,

        command: (action: Command) => void pageCommand(visible, action),
        close,
    };
}
