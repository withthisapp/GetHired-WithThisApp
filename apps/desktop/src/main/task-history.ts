/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Task History
 */

import type { UsageEvent } from "@get-hired/agent-settings";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import { app, type BrowserWindow } from "electron";
import { join } from "node:path";
import { createPool } from "./pool.ts";

export function createTaskHistory(win: BrowserWindow, publishTasks: () => void, beforeModelRequest?: () => void) {
    let usage: ReturnType<typeof openUsageStore> | undefined;
    const getUsage = () => (usage ??= openUsageStore(join(app.getPath("userData"), "operations.sqlite")));
    function record(event: UsageEvent) {
        if (win.isDestroyed()) {
            return;
        }
        pool.record(event);
        try {
            getUsage().record(event);
        } catch {
            console.warn("Could not record AI usage.");
        }
    }

    function recoverTasks() {
        try {
            return getUsage().recoverTasks();
        } catch {
            console.warn("Could not restore task settings.");
        }

        return undefined;
    }
    const saved = recoverTasks();
    const pool = createPool(
        (item) => {
            try {
                if (item) {
                    getUsage().saveTask(item);
                }
            } catch {
                console.warn("Could not save task progress.");
            }
            publishTasks();
        },
        saved?.limit,
        saved?.paused,
        saved?.history,
        beforeModelRequest,
    );

    return {
        getUsage,
        record,
        pool,
        close() {
            pool.close();
            usage?.close();
        },
    };
}
