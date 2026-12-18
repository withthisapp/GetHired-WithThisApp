/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Updates
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { app, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import manifest from "../../../version.json" with { type: "json" };
import { createUpdates } from "../updates.ts";
import type { Pool } from "../pool.ts";
import type { ShellIPC } from "./shell.ts";

export function registerUpdates(ipc: ShellIPC, win: BrowserWindow, pool: Pool) {
    const enabled =
        app.isPackaged &&
        existsSync(join(app.getAppPath(), "updates-enabled")) &&
        (process.platform !== "linux" || !!process.env.APPIMAGE);
    const service = createUpdates(
        app.getPath("userData"),
        manifest,
        enabled ? autoUpdater : undefined,
        () => pool.snapshot().items.some((t) => t.status === "queued" || t.status === "running"),
        (state) => {
            if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
                win.webContents.send("updates:state", state);
            }
        },
    );
    ipc.on("updates:subscribe", () => void service.publish());
    ipc.on("updates:command", (command) => {
        void service.run(command);
    });
    if (!enabled) {
        return;
    }
    const progress = ({ percent }: { percent: number }) => void service.progress(percent);
    autoUpdater.on("error", service.failed);
    autoUpdater.on("download-progress", progress);
    win.once("closed", () => {
        autoUpdater.off("error", service.failed);
        autoUpdater.off("download-progress", progress);
    });
    if (service.automatic) {
        void service.run({ action: "check" });
    }
}
