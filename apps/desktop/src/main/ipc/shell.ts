/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Shell
 */

import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { openCareerStore } from "@get-hired/career-storage";
import { snapshots, type Commands, type Events, type Requests } from "../../shared/ipc.ts";
import type { Pool } from "../pool.ts";

export interface Workflow {
    getCareer(): ReturnType<typeof openCareerStore>;
    invalidateTasks(): void;
    getKey(): Promise<string | undefined>;
    record(event: UsageEvent): void;
    pool: Pool;
}

export type ShellIPC = ReturnType<typeof bindShell>;

type Reply<K extends keyof Requests> = Awaited<ReturnType<Requests[K]>>;
export type RequestHandler<K extends keyof Requests> = (
    ...args: Parameters<Requests[K]>
) => Reply<K> | Promise<Reply<K>>;
type Messages = Commands & Record<(typeof snapshots)[keyof typeof snapshots], () => void>;

interface Routes {
    requests: { [K in keyof Requests]: RequestHandler<K> };
    commands: { [K in keyof Commands]: (...args: Parameters<Commands[K]>) => void };
    snapshots: Record<keyof typeof snapshots, () => void>;
}

export type FeatureRoutes = { [K in keyof Routes]?: Partial<Routes[K]> };

function install<T extends object>(routes: T, bind: <K extends keyof T & string>(channel: K, listener: T[K]) => void) {
    for (const channel in routes) {
        if (Object.hasOwn(routes, channel)) {
            bind(channel, routes[channel]);
        }
    }
}

export function bindShell(win: BrowserWindow) {
    const shell = win.webContents;
    const ipc = shell.ipc;
    const cleanup: (() => void)[] = [];
    function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
        return !shell.isDestroyed() && event.sender === shell && event.senderFrame === shell.mainFrame;
    }
    function handle<K extends keyof Requests>(channel: K, listener: RequestHandler<K>) {
        ipc.handle(channel, async (event, ...args: Parameters<Requests[K]>) => {
            if (!trusted(event)) {
                throw new Error("Invalid IPC sender.");
            }
            try {
                return await listener(...args);
            } catch {
                // Domain failures are typed replies. Keep unexpected native errors in main.
                throw new Error("Desktop request failed (" + channel + ").");
            }
        });
        cleanup.push(() => void ipc.removeHandler(channel));
    }
    function on<K extends keyof Messages>(channel: K, listener: (...args: Parameters<Messages[K]>) => void) {
        const receive = (event: IpcMainEvent, ...args: Parameters<Messages[K]>) => {
            if (trusted(event)) {
                listener(...args);
            }
        };
        ipc.on(channel, receive);
        cleanup.push(() => ipc.off(channel, receive));
    }
    function register(routes: Routes) {
        install(routes.requests, handle);
        install(routes.commands, on);
        install(routes.snapshots, (event, publish) => {
            on(snapshots[event], () => void publish());
        });
    }
    function emit<K extends keyof Events>(channel: K, ...args: Parameters<Events[K]>) {
        if (!shell.isDestroyed()) {
            shell.send(channel, ...args);
        }
    }
    function onReset(cancel: () => void) {
        shell.on("did-start-loading", cancel);
        cleanup.push(() => {
            shell.off("did-start-loading", cancel);
            cancel();
        });
    }
    win.once("closed", () => {
        for (const release of cleanup) {
            release();
        }
    });
    return { register, emit, onReset };
}
