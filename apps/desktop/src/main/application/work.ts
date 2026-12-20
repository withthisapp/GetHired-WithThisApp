/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Work
 */

import type { Posting, Application } from "@get-hired/career-application";
import type { Result } from "@get-hired/agent-assistant";
import { createHash } from "node:crypto";
import { redact } from "@get-hired/agent-assistant";
import { AssistantError, writeWithEvidence } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Pool, Ticket } from "../pool.ts";

export const coverLetter = { question: "Cover Letter", maxCharacters: 2400 } as const;

function lookupAnswer(job: Application, question: string, maxCharacters: number, answerContext?: string) {
    const context = redact(answerContext?.trim() ?? "");
    const label = question.trim().replace(/\s+/g, " ");
    const keyHash = createHash("sha256")
        .update(JSON.stringify([label, maxCharacters, context]))
        .digest("hex");
    return { context, label, keyHash, prior: job.answers.find((a) => a.key === keyHash) };
}

export function currentCoverLetter(job: Application, answerContext?: string) {
    return lookupAnswer(job, coverLetter.question, coverLetter.maxCharacters, answerContext).prior?.text;
}

// A draft belongs to the job for cancellation, but only reports drive tab status.
function pendingJobs<T>(pool: Pool) {
    const pending = new Map<string, { jobId: string; controller: AbortController; task: Promise<T> }>();
    async function run(
        jobId: string,
        identity: string,
        options: Parameters<Pool["run"]>[0],
        execute: (ticket: Ticket) => Promise<T>,
    ) {
        const existing = pending.get(identity);
        if (existing && !existing.controller.signal.aborted) {
            if (options.jobId && options.priority === 1) {
                pool.promote(jobId);
            }
            return existing.task;
        }
        const controller = new AbortController();
        const task = pool.run({ ...options, controller }, execute);
        pending.set(identity, { jobId, controller, task });
        try {
            return await task;
        } finally {
            if (pending.get(identity)?.task === task) {
                pending.delete(identity);
            }
        }
    }
    function cancel(jobId: string) {
        for (const entry of pending.values()) {
            if (entry.jobId === jobId) {
                entry.controller.abort();
            }
        }
    }
    return { run, cancel };
}

export function createApplicationWork(
    pool: Pool,
    career: () => ReturnType<typeof openCareerStore>,
    key: () => Promise<string | undefined>,
    record: (event: UsageEvent) => void,
) {
    const reports = pendingJobs<Application>(pool);
    const answers = pendingJobs<Result>(pool);

    // Job work owns a snapshot, never a WebContents or page tool.
    async function prepare(post: Posting, automatic = false) {
        if (!pool.accepting()) {
            throw new AssistantError("Task cancelled.");
        }
        const store = career();
        const revision = store.revision();
        const id = post.id;
        const cached = store.application(id);
        if (cached) {
            return cached;
        }
        const identity = id + "/" + revision;
        store.rememberPosting(post);
        return reports.run(
            id,
            identity,
            { priority: automatic ? 2 : 1, label: "Prepare application", jobId: id, revision },
            async (ticket) => {
                function check() {
                    ticket.signal.throwIfAborted();
                    if (store.revision() !== revision) {
                        throw new AssistantError("Profile changed. Prepare again.");
                    }
                    if (automatic && !store.preferences().prepare) {
                        throw new AssistantError("Automatic preparation is off.");
                    }
                }
                check();
                const output = await writeWithEvidence(
                    { ...ticket, key, record, check },
                    store.read(),
                    "analyze",
                    post.description,
                    store.preferences(),
                    !!post.url,
                );
                check();
                if (output.kind !== "report") {
                    throw new AssistantError("Could not prepare this job.");
                }
                const report = output.report;
                return store.saveApplication({
                    id,
                    host: post.host,
                    description: post.description,
                    employer: post.employer,
                    url: post.url,
                    location: post.location,
                    report,
                    answers: [],
                });
            },
        );
    }

    async function answer(jobId: string, question: string, maxCharacters: number): Promise<Result> {
        const store = career();
        const job = store.application(jobId);
        if (!job) {
            throw new AssistantError("Review the current job again.");
        }
        const { context, label, keyHash, prior } = lookupAnswer(
            job,
            question,
            maxCharacters,
            store.preferences().answerContext,
        );
        if (prior) {
            return { kind: "answer", text: prior.text, sources: prior.sources };
        }
        const revision = job.report.selection.revision;
        const identity = JSON.stringify([jobId, revision, keyHash]);
        return answers.run(
            jobId,
            identity,
            { label: "Draft application answer", priority: 1, revision },
            async (ticket) => {
                const check = () => {
                    ticket.signal.throwIfAborted();
                    if (
                        store.revision() !== revision ||
                        !store.posting(jobId) ||
                        redact(store.preferences().answerContext?.trim() ?? "") !== context
                    ) {
                        throw new AssistantError("Job or profile changed.");
                    }
                };
                check();
                const input = JSON.stringify({ question: label, maxCharacters, job: job.description, context });
                const result = await writeWithEvidence({ ...ticket, key, record, check }, store.read(), "draft", input);
                check();
                if (result.kind === "answer") {
                    // Another question may have finished while this one was running.
                    const latest = store.application(jobId)!;
                    latest.answers.push({ key: keyHash, question, text: result.text, sources: result.sources });
                    store.saveApplication(latest);
                }
                return result;
            },
        );
    }

    function cancel(jobId: string) {
        reports.cancel(jobId);
        answers.cancel(jobId);
    }
    return { prepare, answer, cancel };
}
