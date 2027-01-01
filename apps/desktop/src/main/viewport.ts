/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Viewport
 */

import { liveContents, type createBrowserWorkspace } from "@get-hired/browser-navigation";
import type { BrowserWindow, WebContentsView } from "electron";
import type { BrowserAPI, ApplicationAction } from "@get-hired/browser-core";
import { createIndicator } from "./indicator.ts";

type Bounds = { left: number; top: number; width: number };
export function createViewport(
    win: BrowserWindow,
    workspace: Pick<
        ReturnType<typeof createBrowserWorkspace>,
        "inEnvironment" | "toggleSidebar" | "command" | "show" | "selectNumber"
    >,
    focusAddress: () => void,
    action: (pageId: number, action: ApplicationAction) => void,
    devURL?: string,
) {
    const shell = win.webContents;
    let visible: WebContentsView | undefined;
    let viewport: Bounds | undefined;

    let indicator: ReturnType<typeof createIndicator> | undefined;
    let details = false;
    function layout() {
        if (!visible || !viewport) {
            return;
        }
        const { width, height } = win.getContentBounds();
        const zoom = shell.getZoomFactor();
        const x = Math.min(width, Math.round(viewport.left * zoom));
        const y = Math.min(height, Math.round(viewport.top * zoom));
        const bounds = { x, y, width: Math.min(width - x, Math.round(viewport.width * zoom)), height: height - y };
        visible.setBounds(bounds);
        indicator?.layout(bounds);
    }

    const present: BrowserAPI["present"] = (pageId, state) => {
        const site = visible && liveContents(visible);
        if (!visible || !site || site.id !== pageId) {
            return;
        }
        if (state && state !== "details" && !indicator) {
            indicator = createIndicator(
                win,
                (name) => {
                    const page = visible && liveContents(visible);
                    if (page && !details) {
                        action(page.id, name);
                    }
                },
                shortcut,
                devURL,
            );
            win.contentView.addChildView(indicator.view);
        }
        indicator?.show(state && state !== "details" ? state : undefined, visible.getBounds());
        if (details !== (state === "details")) {
            details = state === "details";
            // The details screen replaces the site temporarily without changing its geometry.
            visible.setVisible(!details);
            if (details) {
                shell.focus();
            } else {
                site.focus();
            }
        }
    };

    function shortcut(event: Electron.Event, input: Electron.Input) {
        const primary = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
        if (!primary || input.type !== "keyDown" || input.alt || input.shift || input.isComposing) {
            return;
        }
        if (
            (input.code === "KeyL" && (visible || workspace.inEnvironment())) ||
            (input.code === "KeyT" && workspace.inEnvironment())
        ) {
            if (!input.isAutoRepeat) {
                shell.focus();
                focusAddress();
            }
        } else if (input.code === "Backslash") {
            if (!input.isAutoRepeat) {
                workspace.toggleSidebar();
            }
        } else if ((input.code === "KeyR" || input.code === "KeyW") && visible) {
            if (!input.isAutoRepeat) {
                workspace.command(input.code === "KeyR" ? "reload" : "close");
            }
        } else if (input.code === "KeyT" || /^Digit[1-9]$/.test(input.code)) {
            if (!input.isAutoRepeat) {
                if (input.code === "KeyT") {
                    workspace.show("Environment");
                } else {
                    workspace.selectNumber(Number(input.code.slice(-1)));
                }
            }
        } else {
            return;
        }
        event.preventDefault();
    }
    shell.on("before-input-event", shortcut);

    function showView(view: WebContentsView | undefined) {
        if (visible) {
            liveContents(visible)?.off("before-input-event", shortcut);
            if (indicator) {
                indicator.show(undefined, visible.getBounds());
                win.contentView.removeChildView(indicator.view);
            }
            visible.setVisible(true);
            details = false;
            win.contentView.removeChildView(visible);
        }
        visible = view;
        if (visible) {
            visible.webContents.on("before-input-event", shortcut);
            win.contentView.addChildView(visible);
            if (indicator) {
                win.contentView.addChildView(indicator.view);
            }
            layout();
        } else {
            shell.focus();
        }
    }

    win.on("resize", layout);
    return {
        showView,
        present,
        active: () => visible?.webContents,
        resize(next: Bounds) {
            viewport = next;
            layout();
        },
    };
}
