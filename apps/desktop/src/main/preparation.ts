/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Preparation
 */

import type { Posting, Application } from "@get-hired/career-application";
import type { Result } from "@get-hired/agent-assistant";
import { createHash } from "node:crypto";
import { redact } from "@get-hired/agent-assistant";
import { AssistantError, writeWithEvidence } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { TaskState } from "@get-hired/browser-core";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Pool } from "./pool.ts";
import { observePages } from "./observer.ts";

export function createPreparation(pool: Pool, career: () => ReturnType<typeof openCareerStore>,
    key: () => Promise<string | undefined>, record: (event: UsageEvent) => void,
    activePage: Parameters<typeof observePages>[0], loaded: Parameters<typeof observePages>[1],
    publish: Parameters<typeof observePages>[2], changed: () => void) {
    const flights = new Map<string, Promise<Application>>();
    const answers = new Map<string, Promise<Result>>();
    const dismissed = new Set<string>();
    let active: number | undefined;

    // Job work owns a snapshot, never a WebContents or page tool.
    async function prepare(post: Posting, automatic = false) {
        const store = career();
        const revision = store.revision();
        const id = post.id;
        const cached = store.application(id);
        if (cached) return cached;
        const identity = id + "/" + revision;
        const existing = flights.get(identity);
        if (existing) {
            if (!automatic) pool.promote(id);
            return existing;
        }
        store.rememberPosting(post);
        const result = pool.run({ priority: automatic ? 2 : 1, label: "Prepare application", jobId: id, revision }, async ticket => {
            function check() {
                ticket.signal.throwIfAborted();
                if (store.revision() !== revision) throw new AssistantError("Profile changed. Prepare again.");
                if (automatic && !store.preferences().prepare) throw new AssistantError("Automatic preparation is off.");
            }
            check();
            const output = await writeWithEvidence({ ...ticket, key, record, check }, store.read(), "analyze", post.description, store.preferences(), !!post.url);
            check();
            if (output.kind !== "report") throw new AssistantError("Could not prepare this job.");
            const report = output.report;
            return store.saveApplication({
                id, host: post.host, description: post.description,
                employer: post.employer, url: post.url, location: post.location, report, answers: []
            });
        });
        flights.set(identity, result);
        try { return await result; }
        finally { flights.delete(identity); }
    }

    async function answer(jobId: string, question: string, maxCharacters: number): Promise<Result> {
        const store = career();
        const job = store.application(jobId);
        if (!job) throw new AssistantError("Review the current job again.");
        const context = redact(store.preferences().answerContext?.trim() ?? "");
        const keyHash = createHash("sha256").update(JSON.stringify([question, maxCharacters, context])).digest("hex");
        const prior = job.answers.find(a => a.key === keyHash);
        if (prior) return { kind: "answer", text: prior.text, sources: prior.sources };
        const revision = job.report.selection.revision;
        const identity = JSON.stringify([jobId, revision, keyHash]);
        const existing = answers.get(identity);
        if (existing) return existing;
        const task = pool.run({ label: "Draft application answer", priority: 1, revision }, async ticket => {
            const check = () => {
                ticket.signal.throwIfAborted();
                if (store.revision() !== revision || !store.posting(jobId)) throw new AssistantError("Job or profile changed.");
            };
            check();
            const input = JSON.stringify({ question, maxCharacters, job: job.description, context });
            const result = await writeWithEvidence({ ...ticket, key, record, check }, store.read(), "draft", input);
            check();
            if (result.kind === "answer") {
                // Another question may have finished while this one was running.
                const latest = store.application(jobId)!;
                latest.answers.push({ key: keyHash, question, text: result.text, sources: result.sources });
                store.saveApplication(latest);
            }
            return result;
        });
        answers.set(identity, task);
        try { return await task; }
        finally { answers.delete(identity); }
    }

    function focus(tab?: number) {
        active = tab;
        pool.focus(tab === undefined ? undefined : watcher.observed.get(tab)?.id);
    }
    const watcher = observePages(activePage, () => {
        const pages = loaded();
        if (!pages.length) return [];
        try { return career().preferences().prepare ? pages : []; }
        catch { return []; }
    }, publish, post => {
        if (dismissed.has(post.id)) return true;
        const store = career();
        // A failed, interrupted or cancelled job needs a deliberate retry.
        if (store.posting(post.id)) return true;
        void prepare(post, true).catch(() => { });
        return true;
    }, () => { focus(active); changed(); }, ({ record, question, answer }) => {
        career().tracker.answer(record, { question, answer: redact(answer) });
    });

    function state(): TaskState {
        const snapshot = pool.snapshot();
        const tabs: TaskState["tabs"] = {};
        const info = watcher.observed.size || snapshot.items.some(t => t.jobId) ? career().applications() : [];
        const jobs = new Map(info.map(job => [job.id, job]));
        for (const [tab, { id }] of watcher.observed) {
            if (!id || dismissed.has(id) && !jobs.has(id)) continue;
            const job = jobs.get(id);
            const task = snapshot.items.find(i => i.jobId === id);
            if (job && !job.stale) tabs[tab] = "completed";
            else if (task && task.status !== "completed") tabs[tab] = task.status;
        }
        const items = snapshot.items.flatMap(item => {
            if (!item.jobId) return [item];
            const job = jobs.get(item.jobId);
            if (!job || item.status === "completed" && job.stale) return [];
            if (!job.stale && item.status === "interrupted") return [];
            return [{ ...item, label: [job.title, job.employer || job.host].filter(Boolean).join(" · ") }];
        });
        return { ...snapshot, tabs, items };
    }
    function forget(id: string) {
        dismissed.add(id);
        for (const task of pool.snapshot().items) if (task.jobId === id) pool.cancel(task.id);
        career().removeApplication(id);
        changed();
    }
    function retry(id: string) {
        const task = pool.snapshot().items.find(i => i.id === id);
        if (!task?.jobId || !["failed", "interrupted", "cancelled"].includes(task.status)) return;
        const post = career().posting(task.jobId);
        if (post) void prepare(post).catch(() => { });
    }
    return { snapshot: watcher.snapshot, prepare, answer, focus, retry, forget, state, close: watcher.close };
}
export type Preparation = ReturnType<typeof createPreparation>;
