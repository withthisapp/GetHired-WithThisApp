/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Root
 * @description Session
 */

import type { WorkspaceState } from "@get-hired/browser-core";
import type { Page, Tab } from "./pages.ts";
import { currentPage } from "./contents.ts";

export function restorableSession(
    tabs: Tab[],
    active: Tab | undefined,
    screen: WorkspaceState["screen"],
    collapsed: boolean,
) {
    const saved = tabs.filter((tab) => tab.restore);
    const index = active ? saved.indexOf(active) : -1;
    return {
        screen: screen === "Browser" && index < 0 ? "Environment" : screen,
        collapsed,
        urls: saved.map((tab) => tab.restore!),
        active: index,
    };
}

export function workspaceState(
    tabs: Tab[],
    active: Tab | undefined,
    visible: Page | undefined,
    screen: WorkspaceState["screen"],
    collapsed: boolean,
): WorkspaceState {
    return {
        screen,
        collapsed,
        page: currentPage(active, visible),
        tabs: tabs.map(({ id, title, host, icon, journey, openerJourney }) => ({
            id,
            title,
            host,
            icon,
            journey,
            openerJourney,
        })),
    };
}
