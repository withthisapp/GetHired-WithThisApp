/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Work
 */

import {
    eligibleLetter,
    type Posting,
    type Application,
    type LetterTarget,
    type Letter,
} from "@get-hired/career-application";
import type { CareerProfile, Details } from "@get-hired/career-profile";
import type { Result } from "@get-hired/agent-assistant";
import { createHash } from "node:crypto";
import { redact } from "@get-hired/agent-assistant";
import {
    AssistantError,
    writeDocument,
    draftAnswer,
    researchSessions,
    type DocumentRenderer,
} from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Pool, Ticket } from "../pool.ts";

export type Renderer = (profile: CareerProfile, details: Details) => DocumentRenderer;

function lookupAnswer(job: Application, question: string, maxCharacters: number, writing?: string) {
    const context = redact(writing?.trim() ?? "");
    const label = question.trim().replace(/\s+/g, " ");
    const keyHash = createHash("sha256")
        .update(JSON.stringify([label, maxCharacters, context]))
        .digest("hex");
    return { context, label, keyHash, prior: job.answers.find((a) => a.key === keyHash) };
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
    renderer: Renderer,
) {
    const sessions = researchSessions();
    const letters = pendingJobs<Letter>(pool);
    const reports = pendingJobs<Application>(pool);
    const answers = pendingJobs<Result>(pool);

    // Job work owns a snapshot, never a WebContents or page tool.
    function documentContext(store: ReturnType<typeof openCareerStore>, post: Posting, kind: "resume" | "letter") {
        const profile = store.read();
        const preferences = store.preferences();
        const memory = store.documentMemory(post);
        const settings = (p: typeof preferences) => [
            kind === "resume" && [p.documents.pages, p.documents.sectionOrder, p.design],
            kind === "letter" && p.documents.letter,
            p.memory,
            p.writing,
        ];
        const details = store.readDetails();
        function unchanged() {
            if (
                store.revision() !== profile.revision ||
                JSON.stringify(settings(store.preferences())) !== JSON.stringify(settings(preferences)) ||
                JSON.stringify(store.readDetails()) !== JSON.stringify(details) ||
                !store.posting(post.id) ||
                !store.checkMemory(memory)
            ) {
                throw new AssistantError("Job, writing preferences or profile changed. Prepare again.");
            }
        }
        return {
            profile,
            preferences,
            post,
            memory,
            research: sessions.forJob(profile, post),
            render: renderer(profile, details),
            unchanged,
        };
    }

    async function prepare(post: Posting, allowed?: () => boolean) {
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
        if (allowed && !allowed()) {
            throw new AssistantError("Automatic preparation is off.");
        }
        const identity = id + "/" + revision;
        store.rememberPosting(post);
        return reports.run(
            id,
            identity,
            { priority: allowed ? 2 : 1, allowed, label: "Prepare application", jobId: id, revision },
            async (ticket) => {
                function check() {
                    ticket.signal.throwIfAborted();
                    if (store.revision() !== revision) {
                        throw new AssistantError("Profile changed. Prepare again.");
                    }
                    if (allowed && !allowed()) {
                        throw new AssistantError("Automatic preparation is off.");
                    }
                }
                check();
                const current = documentContext(store, post, "resume");
                const output = await writeDocument(
                    {
                        ...ticket,
                        key,
                        record,
                        check: () => {
                            check();
                            current.unchanged();
                        },
                    },
                    current,
                    { kind: "resume" },
                );
                current.unchanged();
                check();
                if (output.kind !== "resume") {
                    throw new AssistantError("Could not prepare this job.");
                }
                const report = output.report;
                return store.saveApplication(
                    {
                        id,
                        host: post.host,
                        description: post.description,
                        employer: post.employer,
                        url: post.url,
                        location: post.location,
                        report,
                        answers: [],
                    },
                    current.memory,
                );
            },
        );
    }

    async function answer(
        jobId: string,
        question: string,
        maxCharacters: number,
        allowed?: () => boolean,
    ): Promise<Result> {
        const store = career();
        const job = store.application(jobId);
        if (!job) {
            throw new AssistantError("Review the current job again.");
        }
        const { context, label, keyHash, prior } = lookupAnswer(
            job,
            question,
            maxCharacters,
            store.preferences().writing,
        );
        if (prior) {
            return { kind: "answer", text: prior.text, sources: prior.sources };
        }
        const revision = job.report.selection.revision;
        const identity = JSON.stringify([jobId, revision, keyHash]);
        return answers.run(
            jobId,
            identity,
            { label: "Draft application answer", priority: 1, revision, allowed },
            async (ticket) => {
                const check = () => {
                    ticket.signal.throwIfAborted();
                    if (
                        store.revision() !== revision ||
                        !store.posting(jobId) ||
                        redact(store.preferences().writing) !== context
                    ) {
                        throw new AssistantError("Job or profile changed.");
                    }
                };
                check();
                const input = JSON.stringify({ question: label, maxCharacters, job: job.description, context });
                const research = sessions.forJob(store.read(), job);
                const result = await draftAnswer({ ...ticket, key, record, check }, research.open(label), input);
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

    async function letter(jobId: string, target: LetterTarget, regenerate = false, allowed?: () => boolean) {
        const store = career();
        const job = store.application(jobId);
        const post = store.posting(jobId);
        if (!job || !post) {
            throw new AssistantError("Reopen this job.");
        }
        const current = documentContext(store, post, "letter");
        const prior = job.letter;
        const writing = redact(current.preferences.writing);
        if (!regenerate && prior && eligibleLetter(prior, target, writing)) {
            return prior;
        }
        const { revision, version, id } = job.report.selection;
        const identity = JSON.stringify([jobId, id, version, target, writing, prior?.id]);
        return letters.run(
            jobId,
            identity,
            { priority: 1, label: "Write cover letter", revision, allowed },
            async (ticket) => {
                function check() {
                    ticket.signal.throwIfAborted();
                    current.unchanged();
                    const latest = store.application(jobId);
                    if (
                        !latest ||
                        latest.report.selection.id !== id ||
                        latest.report.selection.version !== version ||
                        latest.letter?.id !== prior?.id
                    ) {
                        throw new AssistantError("The material changed. Reopen it.");
                    }
                    return latest;
                }
                check();
                const output = await writeDocument({ ...ticket, key, record, check }, current, {
                    kind: "letter",
                    target,
                    report: job.report,
                    previous: prior?.text,
                });
                if (output.kind !== "letter") {
                    throw new AssistantError("Review the letter.");
                }
                check();
                return store.commitLetter(jobId, prior?.id, output.letter, current.memory);
            },
        );
    }

    function cancel(jobId: string) {
        sessions.forget(jobId);
        letters.cancel(jobId);
        reports.cancel(jobId);
        answers.cancel(jobId);
    }
    return { prepare, answer, letter, cancel, research: sessions.forJob };
}
