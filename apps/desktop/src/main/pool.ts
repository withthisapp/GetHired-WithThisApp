/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Pool
 */

import type { TaskInfo, TaskState } from "@get-hired/browser-core";
import { AssistantError } from "@get-hired/agent-assistant/service";
import { setTimeout as delay } from "node:timers/promises";

type Options = {
    label: string;
    priority: 0 | 1 | 2 | 3;
    controller?: AbortController;
    jobId?: string;
    revision?: number;
};
export type Ticket = {
    taskId: string;
    signal: AbortSignal;
    beforeRequest: (signal: AbortSignal) => Promise<void>;
    rateLimited: (retryAfter: string | null) => void;
};
interface Pending {
    info: TaskInfo;
    priority: Options["priority"];
    controller: AbortController;
    start: () => Promise<void>;
}

export function createPool(changed: (item?: TaskInfo) => void, limit = 3, paused = false, history: TaskInfo[] = []) {
    const pending = new Map<string, Pending>();
    let focused: string | undefined;
    let closed = false;
    let blockedUntil = 0;
    let timer: NodeJS.Timeout | undefined;
    let backoff = 0;
    const rank = (task: Pending) => (task.priority === 2 && task.info.jobId === focused ? 1 : task.priority);
    function dispatch() {
        if (closed || paused || blockedUntil > Date.now()) {
            return;
        }
        const all = [...pending.values()];
        const active = all.filter((t) => t.info.status === "running");
        let running = active.length;
        let background = active.filter((t) => rank(t) >= 2).length;
        const queue = all.filter((t) => t.info.status === "queued").sort((a, b) => rank(a) - rank(b));
        for (const task of queue) {
            // Reserve one slot for direct requests, even with many open tabs.
            if (running >= limit || (rank(task) >= 2 && background >= Math.max(1, limit - 1))) {
                break;
            }
            if (rank(task) >= 2) {
                background++;
            }
            running++;
            void task.start();
        }
    }
    function rateLimited(header: string | null) {
        if (closed) {
            return;
        }
        const ms =
            header && /^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header ?? "") - Date.now();
        const wait = Number.isFinite(ms) && ms > 0 ? ms : Math.min(60000, 2000 * 2 ** backoff++);
        blockedUntil = Math.max(blockedUntil, Date.now() + Math.min(2147483000, Math.ceil(wait)));
        clearTimeout(timer);
        timer = setTimeout(() => {
            blockedUntil = 0;
            changed();
            dispatch();
        }, blockedUntil - Date.now());
        changed();
    }
    async function beforeRequest(signal: AbortSignal) {
        while (blockedUntil > Date.now()) {
            await delay(blockedUntil - Date.now(), undefined, { signal });
        }
        signal.throwIfAborted();
    }
    function run<T>(options: Options, execute: (ticket: Ticket) => Promise<T>): Promise<T> {
        const controller = options.controller ?? new AbortController();
        const { signal } = controller;
        if (closed || signal.aborted) {
            return Promise.reject(new AssistantError("Task cancelled."));
        }
        const info: TaskInfo = {
            id: crypto.randomUUID(),
            label: options.label,
            jobId: options.jobId,
            revision: options.revision,
            status: "queued",
            requests: 0,
        };
        return new Promise<T>((resolve, reject) => {
            function finish(status: TaskInfo["status"], message?: string) {
                pending.delete(info.id);
                signal.removeEventListener("abort", abort);
                info.status = status;
                info.message = message;
                if (closed) {
                    return;
                }
                history.unshift(info);
                history.splice(50);
                changed(info);
                queueMicrotask(dispatch);
            }
            function abort() {
                // A running task retains its slot until the underlying operation settles.
                if (info.status !== "queued") {
                    return;
                }
                finish("cancelled");
                reject(new AssistantError("Task cancelled."));
            }
            async function start() {
                info.status = "running";
                changed(info);
                try {
                    signal.throwIfAborted();
                    const value = await execute({ taskId: info.id, signal, beforeRequest, rateLimited });
                    signal.throwIfAborted();
                    finish("completed");
                    resolve(value);
                } catch (error) {
                    const message =
                        error instanceof AssistantError ? error.message : "Task failed. Check the input and try again.";
                    finish(signal.aborted ? "cancelled" : "failed", signal.aborted ? undefined : message);
                    reject(signal.aborted ? new AssistantError("Task cancelled.") : error);
                }
            }
            pending.set(info.id, { info, controller, priority: options.priority, start });
            signal.addEventListener("abort", abort, { once: true });
            changed(info);
            queueMicrotask(dispatch);
        });
    }
    function snapshot(): Omit<TaskState, "tabs"> {
        const live = [...pending.values()].sort((a, b) => rank(a) - rank(b));
        return { limit, paused, blockedUntil, items: [...live.map((t) => t.info), ...history] };
    }
    return {
        run,
        snapshot,
        focus(id?: string) {
            if (focused === id) {
                return;
            }
            focused = id;
            changed();
            queueMicrotask(dispatch);
        },
        promote(jobId: string) {
            for (const task of pending.values()) {
                if (task.info.jobId === jobId) {
                    task.priority = 1;
                }
            }
            queueMicrotask(dispatch);
        },
        record(taskId: string, status: number | null) {
            const info = pending.get(taskId)?.info;
            if (status && status < 400 && blockedUntil <= Date.now()) {
                backoff = 0;
            }
            if (info) {
                info.requests++;
                changed(info);
            }
        },
        pause(value: boolean) {
            paused = value;
            changed();
            queueMicrotask(dispatch);
        },
        limit(value: number) {
            if (!Number.isInteger(value) || value < 1 || value > 8) {
                return;
            }
            limit = value;
            changed();
            queueMicrotask(dispatch);
        },
        invalidate(revision: number, automatic: boolean) {
            for (const task of pending.values()) {
                if (
                    (task.info.revision !== undefined && task.info.revision !== revision) ||
                    (!automatic && task.priority === 2 && task.info.jobId)
                ) {
                    task.controller.abort();
                }
            }
        },
        cancel(id: string) {
            pending.get(id)?.controller.abort();
        },
        close() {
            closed = true;
            clearTimeout(timer);
            for (const task of pending.values()) {
                task.controller.abort();
            }
        },
    };
}
export type Pool = ReturnType<typeof createPool>;
