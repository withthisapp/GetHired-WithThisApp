/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Pool
 */

import type { TaskInfo, TaskState } from "@get-hired/browser-core";
import { AssistantError } from "@get-hired/agent-assistant/service";
import { addModelUsage, type ModelCall, type ModelUsage, type UsageEvent } from "@get-hired/agent-settings";
import { modelUsage } from "@get-hired/agent-settings/usage";
import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as delay } from "node:timers/promises";

type Options = {
    label: string;
    priority: 0 | 1 | 2 | 3;
    controller?: AbortController;
    jobId?: string;
    revision?: number;
    allowed?: (() => boolean) | undefined;
};
export type Ticket = {
    taskId: string;
    signal: AbortSignal;
    beforeRequest: (signal: AbortSignal) => Promise<void>;
    rateLimited: (retryAfter: string | null) => void;
};
type Measurement = { requests: number; usage?: ModelUsage; calls?: ModelCall[] };
interface Pending {
    info: TaskInfo;
    measurement: Measurement | undefined;
    priority: Options["priority"];
    allowed: Options["allowed"];
    controller: AbortController;
    start: () => Promise<void>;
}

export function createPool(
    changed: (item?: TaskInfo) => void,
    limit = 3,
    paused = false,
    history: TaskInfo[] = [],
    beforeModelRequest?: () => void,
) {
    const pending = new Map<string, Pending>();
    const measured = new AsyncLocalStorage<Measurement>();
    let focused: string | undefined;
    let closed = false;
    let installing = false;
    const accepting = () => !closed && !installing;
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
    async function beforeRequest(signal: AbortSignal, allowed?: () => boolean) {
        while (blockedUntil > Date.now()) {
            await delay(blockedUntil - Date.now(), undefined, { signal });
        }
        signal.throwIfAborted();
        if (allowed && !allowed()) {
            throw new AssistantError("Sol access changed. Review this step again.");
        }
        beforeModelRequest?.();
    }
    function run<T>(options: Options, execute: (ticket: Ticket) => Promise<T>): Promise<T> {
        const controller = options.controller ?? new AbortController();
        const { signal } = controller;
        if (!accepting() || signal.aborted) {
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
                    const value = await execute({
                        taskId: info.id,
                        signal,
                        beforeRequest: (current) => beforeRequest(current, options.allowed),
                        rateLimited,
                    });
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
            pending.set(info.id, {
                info,
                // A different tab may resume the queue. Only the original
                // caller pays for this task, even when others join it.
                measurement: measured.getStore(),
                controller,
                priority: options.priority,
                allowed: options.allowed,
                start: AsyncLocalStorage.bind(start),
            });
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
        async measure<T>(work: () => Promise<T>) {
            const measurement: Measurement = { requests: 0 };
            const result = await measured.run(measurement, work);
            return { result, ...measurement };
        },
        snapshot,
        accepting,
        // An update owns an idle queue until exit or failure. Pausing still admits work.
        beginUpdate() {
            if (!accepting() || pending.size) {
                return false;
            }
            installing = true;
            return true;
        },
        cancelUpdate() {
            installing = false;
        },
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
        record(event: UsageEvent) {
            const { taskId, status } = event;
            const task = pending.get(taskId);
            if (status && status < 400 && blockedUntil <= Date.now()) {
                backoff = 0;
            }
            if (task) {
                task.info.requests++;
                const { measurement } = task;
                if (measurement) {
                    measurement.requests++;
                    const usage = modelUsage(event);
                    measurement.usage = addModelUsage(measurement.usage, usage);
                    // Keep the request's own array until this IPC operation
                    // settles, including any subsequent local policy checks.
                    (measurement.calls ??= []).push({
                        feature: event.feature,
                        outcome: event.outcome,
                        usage,
                        decisions: event.decisions ?? [],
                    });
                }
                changed(task.info);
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
        invalidate(revision: number) {
            for (const task of pending.values()) {
                if (
                    (task.info.revision !== undefined && task.info.revision !== revision) ||
                    (task.allowed && !task.allowed())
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
