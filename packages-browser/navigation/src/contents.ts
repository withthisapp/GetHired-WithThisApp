/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Root
 * @description Contents
 */

import type { WebContents } from "electron";
import type { Command, PageState } from "@get-hired/browser-core";
import type { Page, Tab } from "./pages.ts";

// Electron can release the native contents before the view is detached.
// Its WebContentsView declaration only describes the live instance.
export function liveContents(view: { readonly webContents?: WebContents | null }) {
    const contents = view.webContents;
    return contents && !contents.isDestroyed() ? contents : undefined;
}

export function currentPage(active: Tab | undefined, visible: Page | undefined): PageState | undefined {
    if (!active || !visible) {
        return;
    }
    const contents = liveContents(visible.view);
    if (!contents) {
        return;
    }
    const history = contents.navigationHistory;
    return {
        activeId: active.id,
        journey: active.journey,
        pageId: contents.id,
        url: contents.getURL() || visible.requested,
        loading: contents.isLoadingMainFrame(),
        status: visible.status,
        error: visible.error,
        back: history.canGoBack(),
        forward: history.canGoForward(),
        popup: active.pages.length > 1,
    };
}

export function loadPage(page: Page, url: string, onFailure: () => void) {
    page.requested = url;
    const contents = page.view.webContents;
    void contents.loadURL(url).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ERR_ABORTED" || contents.isDestroyed() || page.requested !== url) {
            return;
        }
        page.error = error.code ?? "Navigation failed";

        onFailure();
    });
}

export function pageCommand(visible: Page | undefined, action: Command) {
    if (!visible) {
        return;
    }
    const contents = liveContents(visible.view);
    if (!contents) {
        return;
    }
    switch (action) {
        case "back":
            contents.navigationHistory.goBack();
            break;
        case "forward":
            contents.navigationHistory.goForward();
            break;
        case "reload":
            contents.reload();
            break;
        case "stop":
            contents.stop();
            break;
        case "close":
            contents.close();
            break;
    }
}

// Do not wake restored tabs or inspect sign-in popup stacks.
export function loadedPages(tabs: Tab[]) {
    return tabs.flatMap((tab) => {
        const page = tab.pages[0];
        if (tab.pages.length !== 1 || !page || page.error || (page.status ?? 0) >= 400) {
            return [];
        }
        const contents = liveContents(page.view);
        return contents && !contents.isLoadingMainFrame() ? [{ tab: tab.id, contents }] : [];
    });
}
