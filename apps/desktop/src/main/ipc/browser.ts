/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Browser
 */

import type { Command, TabAction } from "@get-hired/browser-core";
import type { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { type Preparation } from "../preparation.ts";
import type { ShellIPC } from "./shell.ts";

export function registerBrowser(
    ipc: ShellIPC,
    workspace: ReturnType<typeof createBrowserWorkspace>,
    active: () => Electron.WebContents | undefined,
    preparation: Preparation,
    resize: (viewport: { left: number; top: number; width: number }) => void,
) {
    ipc.handle("browser:context", (pageId) => {
        const page = active();
        if (!page || page.id !== pageId) {
            return null;
        }
        const info = preparation.snapshot(page);
        return info
            ? {
                  version: info.version,
                  kind: info.kind,
                  method: info.method,
                  document: info.document,
                  scope: info.scope,
              }
            : null;
    });
    ipc.on("viewport", (left: number, top: number, width: number) => {
        if (!Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0) {
            return;
        }
        if (!Number.isFinite(width) || width < 0) {
            return;
        }
        resize({ left, top, width });
    });
    ipc.handle("workspace:read-shortcuts", () => workspace.readShortcuts());
    ipc.handle("workspace:save-shortcuts", (sites) => workspace.saveShortcuts(sites));
    ipc.on("workspace:subscribe", () => {
        workspace.display();
    });
    ipc.on("workspace:show", (screen) => {
        workspace.show(screen);
    });
    ipc.on("workspace:toggle-sidebar", () => {
        workspace.toggleSidebar();
    });
    ipc.on("tab", (action: TabAction | null) => {
        if (action) {
            workspace.tab(action);
        }
    });
    ipc.on("navigate", (input: string) => {
        workspace.navigate(input);
    });
    ipc.on("command", (command: Command) => {
        workspace.command(command);
    });
}
