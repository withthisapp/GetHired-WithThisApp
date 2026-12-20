/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Viewport
 */

import { liveContents, type createBrowserWorkspace } from "@get-hired/browser-navigation";
import { View, type BrowserWindow, type WebContentsView } from "electron";

type Bounds = { left: number; top: number; width: number };
export function createViewport(
    win: BrowserWindow,
    workspace: Pick<
        ReturnType<typeof createBrowserWorkspace>,
        "inEnvironment" | "toggleSidebar" | "command" | "show" | "selectNumber"
    >,
    focusAddress: () => void,
) {
    const shell = win.webContents;
    let visible: WebContentsView | undefined;
    let viewport: Bounds | undefined;

    // A native web view would cover an HTML overlay. Clip its right edge
    // on compact windows so opening the panel does not reflow the site.
    const clip = new View();
    let clipped = false;
    function layout() {
        if (!visible || !viewport) {
            return;
        }
        const { width, height } = win.getContentBounds();
        const zoom = shell.getZoomFactor();
        const x = Math.min(width, Math.round(viewport.left * zoom));
        const y = Math.min(height, Math.round(viewport.top * zoom));
        const bounds = { x, y, width: Math.min(width - x, Math.round(viewport.width * zoom)), height: height - y };
        const overlay = bounds.width < 760 * zoom && width - x - bounds.width > 200 * zoom;
        if (overlay !== clipped) {
            if (clipped) {
                clip.removeChildView(visible);
                win.contentView.removeChildView(clip);
                win.contentView.addChildView(visible);
            } else {
                win.contentView.removeChildView(visible);
                clip.addChildView(visible);
                win.contentView.addChildView(clip);
            }
            clipped = overlay;
        }
        if (overlay) {
            clip.setBounds(bounds);
        }
        visible.setBounds(overlay ? { x: 0, y: 0, width: width - x, height: height - y } : bounds);
    }

    function shortcut(event: Electron.Event, input: Electron.Input) {
        const primary = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
        if (!primary || input.type !== "keyDown" || input.alt || input.shift || input.isComposing) {
            return;
        }
        if (
            (input.code === "KeyL" && (visible || workspace.inEnvironment())) ||
            (input.code === "KeyT" && workspace.inEnvironment())
        ) {
            shell.focus();
            focusAddress();
        } else if (input.code === "Backslash") {
            if (!input.isAutoRepeat) {
                workspace.toggleSidebar();
            }
        } else if (input.code === "KeyR" && visible) {
            workspace.command("reload");
        } else if (input.code === "KeyW" && visible) {
            if (!input.isAutoRepeat) {
                workspace.command("close");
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
            if (clipped) {
                clip.removeChildView(visible);
                win.contentView.removeChildView(clip);
                clipped = false;
            } else {
                win.contentView.removeChildView(visible);
            }
        }
        visible = view;
        if (visible) {
            visible.webContents.on("before-input-event", shortcut);
            win.contentView.addChildView(visible);
            layout();
        } else {
            shell.focus();
        }
    }

    win.on("resize", layout);
    return {
        showView,
        active: () => visible?.webContents,
        resize(next: Bounds) {
            viewport = next;
            layout();
        },
    };
}
