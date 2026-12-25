/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Field Request
 */

import {
    canSolve,
    deferredLocationFields,
    profileSuggestion,
    semanticCandidate,
    type Field,
} from "@get-hired/career-application";
import { redact, type Result, type Request } from "@get-hired/agent-assistant";
import {
    addRows,
    AssistantError,
    runAssistant,
    solveForm,
    stale,
    menuRecovery,
    type MenuDecision,
} from "@get-hired/agent-assistant/service";
import type { Pool, Ticket } from "../pool.ts";
import type { Preparation } from "../preparation.ts";
import { inspectPage } from "../page.ts";
import { fieldTools } from "./writing.ts";
import { planSave, postingForMemory } from "./memory.ts";

type FieldRequest =
    | Exclude<Parameters<typeof runAssistant>[1], { action: "analyze" | "scan" }>
    | Extract<Request, { action: "add" | "batch" | "solve" }>;

export async function runFieldRequest(
    request: FieldRequest,
    context: Parameters<typeof fieldTools>[1],
    {
        client,
        controller,
        pool,
        preparation,
        allowed,
        snapshot,
        pinRevision,
    }: {
        client: Parameters<typeof runAssistant>[0];
        controller: AbortController;
        pool: Pick<Pool, "run">;
        allowed: (() => boolean) | undefined;
        preparation: Pick<Preparation, "answer" | "research">;
        snapshot: Parameters<typeof runAssistant>[3];
        pinRevision(revision: number): void;
    },
): Promise<Result> {
    const { page, store, record, check, known, decisions } = context;
    // Recovery runs outside the local page task and has no write capability.
    // Do not let a slow or paused AI queue hold a live menu indefinitely.
    let remaining = 3;
    const { tools, write, fillBatch, offer } = fieldTools(request, context, async (field, value, sample) => {
        if (!remaining) {
            return;
        }
        const decide = menuRecovery(field, value, sample);
        if (!decide) {
            return;
        }
        const key = typeof client.key === "string" ? client.key : await client.key();
        check();
        if (!key) {
            return;
        }
        remaining--;
        const attempt = new AbortController();
        const cancel = () => void attempt.abort();
        controller.signal.addEventListener("abort", cancel, { once: true });
        const timeout = setTimeout(cancel, 8000);
        try {
            return await pool.run({ label: "Review menu choices", priority: 0, controller: attempt }, (ticket) =>
                decide({ ...client, key, ...ticket }),
            );
        } catch {
            check();
            return { action: "request_review" } as MenuDecision;
        } finally {
            clearTimeout(timeout);
            controller.signal.removeEventListener("abort", cancel);
        }
    });
    if (request.action === "solve") {
        const { jobId } = request;
        const job = jobId ? store.application(jobId) : undefined;
        // A form can ask career questions without accepting documents.
        // Reuse its verified posting even when no PDF has been prepared.
        const posting = job ? undefined : postingForMemory(store, jobId, context.posting);
        const profile = snapshot();
        const source = job ?? posting;
        if (
            (jobId && !job && !posting) ||
            (job && job.report.selection.revision !== profile.revision) ||
            (record?.jobId && jobId && record.jobId !== jobId)
        ) {
            throw new AssistantError(stale);
        }
        const details = store.readDetails();
        const initial = await tools.inspectFields();
        check();
        if (!initial || initial.token !== request.token) {
            throw new AssistantError(stale);
        }
        const ids = new Set(request.ids);
        // A selected resume by itself is not evidence of the active posting.
        const bound =
            !!jobId &&
            (record?.jobId ?? context.posting?.id) === jobId &&
            (!context.posting || context.posting.id === jobId);
        function eligible(fields: Field[]) {
            const deferred = deferredLocationFields(fields);
            const { learn, reuse, additional } = store.permissions();
            return fields.filter((f) => {
                const match = known.get(f.id);
                if (
                    (f.purpose === "additional" && !additional) ||
                    !ids.has(f.id) ||
                    deferred.has(f.id) ||
                    !canSolve(f, match, bound && !!(learn || reuse))
                ) {
                    return false;
                }
                const rule = profileSuggestion(f, details, job);
                return !rule || !!rule.promptOnly;
            });
        }
        return pool.run({ label: "Complete application questions", priority: 0, controller }, (ticket) =>
            solveForm(
                { ...client, ...ticket },
                {
                    order: initial.fields.map((f: Field) => f.id),
                    fields: eligible(initial.fields),
                    memory: {
                        job: job ?? posting,
                        read: () => (store.permissions().reuse ? store.answers() : []),
                        plan(field, retention) {
                            check();
                            if (store.permissions().learn) {
                                context.memory.plan(field, initial, jobId, retention);
                            }
                        },
                        reused(field, origin) {
                            check();
                            if (store.permissions().learn) {
                                context.memory.reused(field, initial, jobId, origin);
                            }
                        },
                    },
                    profile,
                    research: source && preparation.research(profile, source),
                    details,
                    job: job
                        ? { title: job.report.title, employer: job.employer, description: job.description }
                        : posting,
                    context: redact(store.preferences().writing),
                    additional: store.permissions().additional,
                    async inspect() {
                        const scan = await tools.inspectFields();
                        check();
                        if (
                            !scan ||
                            scan.step !== initial.step ||
                            scan.frame !== initial.frame ||
                            JSON.stringify(store.readDetails()) !== JSON.stringify(details)
                        ) {
                            throw new AssistantError(stale);
                        }
                        return eligible(scan.fields);
                    },
                    async write(field, value, draft) {
                        if (draft && record && record.jobId === jobId) {
                            store.tracker.answer(record.id, { question: redact(field.label), draft: value });
                        }
                        return write(field, value);
                    },
                },
            ),
        );
    }
    if (request.action === "batch" || request.action === "add") {
        const job = request.jobId ? store.application(request.jobId) : undefined;
        if (request.jobId && !job) {
            throw new AssistantError(stale);
        }
        pinRevision(job?.report.selection.revision ?? store.revision());
        let count = 0;
        if (request.action === "batch") {
            return { kind: "progress", ...(await fillBatch(request.values, job, client, snapshot)) };
        } else {
            const available = snapshot().experiences.filter((e) => e.kind === request.section).length;
            count = await addRows(client, tools, request, available, (id) =>
                inspectPage(page, { action: "add", id, section: request.section }),
            );
        }
        return { kind: "progress", count };
    }
    const outcome = { saveFailed: false };
    const execute = (ticket?: Ticket) =>
        runAssistant(
            { ...client, ...ticket },
            request,
            {
                job: request.action === "match" && request.jobId ? store.application(request.jobId) : undefined,
                writing: redact(store.preferences().writing),
                answer:
                    request.action === "draft" && request.jobId
                        ? (label, limit) => preparation.answer(request.jobId!, redact(label), limit, allowed)
                        : undefined,
                recordDraft:
                    record && request.action === "draft" && record.jobId === request.jobId
                        ? (label, draft) => void store.tracker.answer(record.id, { question: redact(label), draft })
                        : undefined,
                ...tools,
                preferences: () => (store.permissions().reuse ? store.readDetails() : undefined),
                availableSources: () => {
                    const profile = snapshot();
                    const roles = profile.experiences.filter((e) => e.kind === "work");
                    return {
                        details: Object.keys(store.readDetails()).length > 0,
                        history: roles.some((e) => e.end === "present"),
                        calculation: !!roles.length && roles.every((e) => !!e.start && !!e.end),
                        evidence: profile.facts.some((f) => f.status === "confirmed"),
                    };
                },
                savedQuestions: () =>
                    store.permissions().reuse
                        ? store
                              .answers()
                              .filter(semanticCandidate)
                              .map(({ id, question, meaning }) => ({ id, question, meaning }))
                        : [],
                fillField:
                    request.action === "fill"
                        ? async (field) => {
                              const commit = planSave(
                                  store,
                                  field,
                                  known.get(field.id),
                                  request,
                                  record?.jobId ?? context.posting?.id,
                                  context.posting,
                              );
                              const ok = await write(field, request.value);
                              if (ok && commit) {
                                  try {
                                      check();
                                      commit();
                                  } catch {
                                      outcome.saveFailed = true;
                                  }
                              }
                              return ok;
                          }
                        : undefined,
            },
            snapshot,
        );
    if (request.action === "match" || request.action === "option" || (request.action === "draft" && !request.jobId)) {
        let label;
        if (request.action === "match") {
            label = "Match form fields";
        } else if (request.action === "option") {
            label = "Suggest option";
        } else {
            label = "Draft answer";
        }
        const result = await pool.run({ label, priority: 0, controller }, execute);
        check();
        if (request.action === "option") {
            if (result.kind === "option") {
                offer(request.id, result.value);
            }
            if (result.kind === "categories" && request.preferred) {
                offer(request.id, result.choices[request.preferred] ?? "");
            }
        }
        if (result.kind === "matches") {
            for (const [id, item] of Object.entries(result.decisions ?? {})) {
                decisions.set(id, item);
            }
            for (const [id, match] of Object.entries(result.matches)) {
                known.set(id, match);
            }
        }
        return result;
    }
    const result = await execute();
    return result.kind === "filled" && outcome.saveFailed ? { ...result, ...outcome } : result;
}
