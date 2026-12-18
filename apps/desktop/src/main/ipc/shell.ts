/**
 * @author GetHired Contributors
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

// Keep the native event inside the sender check. Handlers receive only
// the channel payload, with the same argument types as Electron IPC.
type Payload<T> = T extends (event: never, ...args: infer Args) => infer R ? (...args: Args) => R : never;

export function bindShell(win: BrowserWindow) {
    const shell = win.webContents;
    const cleanup: (() => void)[] = [];
    function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
        return !shell.isDestroyed() && event.sender === shell && event.senderFrame === shell.mainFrame;
    }
    function handle(channel: string, listener: Payload<Parameters<typeof ipcMain.handle>[1]>) {
        ipcMain.handle(channel, (event, ...args) => {
            if (trusted(event)) {
                return listener(...args);
            }
        });
        cleanup.push(() => void ipcMain.removeHandler(channel));
    }
    function on(channel: string, listener: Payload<Parameters<typeof ipcMain.on>[1]>) {
        const receive = (event: IpcMainEvent, ...args: unknown[]) => {
            if (trusted(event)) {
                listener(...args);
            }
        };
        ipcMain.on(channel, receive);
        cleanup.push(() => ipcMain.off(channel, receive));
    }
    function onReset(cancel: () => void) {
        shell.on("did-start-loading", cancel);
        cleanup.push(cancel);
    }
    win.once("closed", () => {
        for (const release of cleanup) {
            release();
        }
    });
    return { handle, on, onReset };
}
