/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main_Ipc
 * @description Shell
 */

import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Pool } from "../pool.ts";

export interface Workflow {
    getCareer(): ReturnType<typeof openCareerStore>;
    invalidateTasks(): void;
    getKey(): Promise<string | undefined>;
    record(event: UsageEvent): void;
    pool: Pool;
}

export type ShellIPC = ReturnType<typeof bindShell>;

export function bindShell(win: BrowserWindow) {
    const shell = win.webContents;
    const cleanup: (() => void)[] = [];
    function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
        return !shell.isDestroyed() && event.sender === shell && event.senderFrame === shell.mainFrame;
    }
    function handle(channel: string, listener: Parameters<typeof ipcMain.handle>[1]) {
        ipcMain.handle(channel, (event, ...args) => {
            if (trusted(event)) return listener(event, ...args);
        });
        cleanup.push(() => ipcMain.removeHandler(channel));
    }
    function on(channel: string, listener: Parameters<typeof ipcMain.on>[1]) {
        const receive = (event: IpcMainEvent, ...args: unknown[]) => {
            if (trusted(event)) listener(event, ...args);
        };
        ipcMain.on(channel, receive);
        cleanup.push(() => ipcMain.off(channel, receive));
    }
    function onReset(cancel: () => void) {
        shell.on("did-start-loading", cancel);
        cleanup.push(cancel);
    }
    win.once("closed", () => { for (const release of cleanup) release(); });
    return { handle, on, onReset };
}
