/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Preparation
 */

import { redact } from "@get-hired/agent-assistant";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { TaskState } from "@get-hired/browser-core";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Pool } from "./pool.ts";
import { observePages } from "./observer.ts";
import { createApplicationWork } from "./application/work.ts";

export function createPreparation(
    pool: Pool,
    career: () => ReturnType<typeof openCareerStore>,
    key: () => Promise<string | undefined>,
    record: (event: UsageEvent) => void,
    activePage: Parameters<typeof observePages>[0],
    loaded: Parameters<typeof observePages>[1],
    publish: Parameters<typeof observePages>[2],
    changed: () => void,
    renderer: Parameters<typeof createApplicationWork>[4],
) {
    const { prepare, answer, letter, cancel, research } = createApplicationWork(pool, career, key, record, renderer);
    const dismissed = new Set<string>();
    let active: number | undefined;

    function focus(tab?: number) {
        active = tab;
        pool.focus(tab === undefined ? undefined : watcher.observed.get(tab)?.id);
    }
    const watcher = observePages(
        activePage,
        () => {
            const pages = loaded();
            if (!pages.length) {
                return [];
            }
            try {
                return career().preferences().prepare ? pages : [];
            } catch {
                return [];
            }
        },
        publish,
        (post) => {
            if (dismissed.has(post.id)) {
                return true;
            }
            const store = career();
            // A failed, interrupted or cancelled job needs a deliberate retry.
            if (store.posting(post.id)) {
                return true;
            }
            void prepare(post, true).catch(() => {});
            return true;
        },
        () => {
            focus(active);
            changed();
        },
        pool.accepting,
        ({ record: recordId, question, answer: answerText }) => {
            career().tracker.answer(recordId, { question, answer: redact(answerText) });
        },
    );

    function state(): TaskState {
        const snapshot = pool.snapshot();
        const tabs: TaskState["tabs"] = {};
        const info = watcher.observed.size || snapshot.items.some((t) => t.jobId) ? career().applications() : [];
        const jobs = new Map(info.map((job) => [job.id, job]));
        for (const [tab, { id }] of watcher.observed) {
            if (!id || (dismissed.has(id) && !jobs.has(id))) {
                continue;
            }
            const job = jobs.get(id);
            const task = snapshot.items.find((i) => i.jobId === id);
            if (job && !job.stale) {
                tabs[tab] = "completed";
            } else if (task && task.status !== "completed") {
                tabs[tab] = task.status;
            }
        }
        const items = snapshot.items.flatMap((item) => {
            if (!item.jobId) {
                return [item];
            }
            const job = jobs.get(item.jobId);
            if (!job || (item.status === "completed" && job.stale)) {
                return [];
            }
            if (!job.stale && item.status === "interrupted") {
                return [];
            }
            return [{ ...item, label: [job.title, job.employer || job.host].filter(Boolean).join(" · ") }];
        });
        return { ...snapshot, tabs, items };
    }
    function forget(id: string) {
        dismissed.add(id);
        cancel(id);
        career().removeApplication(id);
        changed();
    }
    function retry(id: string) {
        const task = pool.snapshot().items.find((i) => i.id === id);
        if (!task?.jobId || !["failed", "interrupted", "cancelled"].includes(task.status)) {
            return;
        }
        const post = career().posting(task.jobId);
        if (post) {
            void prepare(post).catch(() => {});
        }
    }
    return {
        snapshot: watcher.snapshot,
        prepare,
        answer,
        letter,
        research,
        focus,
        retry,
        forget,
        state,
        close: watcher.close,
    };
}
export type Preparation = ReturnType<typeof createPreparation>;
