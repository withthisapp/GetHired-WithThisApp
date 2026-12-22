/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Browser
 */

import type { BrowserAPI, TabAction } from "@get-hired/browser-core";
import type { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { pageContext } from "../context.ts";
import type { Preparation } from "../preparation.ts";
import type { FeatureRoutes } from "./shell.ts";

export function browserRoutes(
    workspace: ReturnType<typeof createBrowserWorkspace>,
    active: () => Electron.WebContents | undefined,
    preparation: Preparation,
    present: BrowserAPI["present"],
    resize: (viewport: { left: number; top: number; width: number }) => void,
) {
    return {
        requests: {
            "browser:context": (pageId) => {
                const page = active();
                if (!page || page.id !== pageId) {
                    return null;
                }
                const info = preparation.snapshot(page);
                return info ? pageContext(info) : null;
            },
            "workspace:read-shortcuts": workspace.readShortcuts,
            "workspace:save-shortcuts": workspace.saveShortcuts,
        },
        commands: {
            "application:present": present,
            viewport: (left, top, width) => {
                if (!Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0) {
                    return;
                }
                if (!Number.isFinite(width) || width < 0) {
                    return;
                }
                resize({ left, top, width });
            },
            "workspace:show": workspace.show,
            "workspace:toggle-sidebar": workspace.toggleSidebar,
            tab: (action: TabAction | null) => {
                if (action) {
                    workspace.tab(action);
                }
            },
            navigate: workspace.navigate,
            command: workspace.command,
        },
        snapshots: {
            state: workspace.display,
        },
    } satisfies FeatureRoutes;
}
