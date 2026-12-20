/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Field Request
 */

import { semanticCandidate } from "@get-hired/career-application";
import { redact, type Result, type Request } from "@get-hired/agent-assistant";
import {
    addRows,
    AssistantError,
    runAssistant,
    stale,
    menuRecovery,
    type MenuDecision,
} from "@get-hired/agent-assistant/service";
import type { Pool, Ticket } from "../pool.ts";
import type { Preparation } from "../preparation.ts";
import { inspectPage } from "../page.ts";
import { fieldTools } from "./writing.ts";
import { planSave } from "./memory.ts";

type FieldRequest =
    | Exclude<Parameters<typeof runAssistant>[1], { action: "analyze" | "scan" }>
    | Extract<Request, { action: "add" | "batch" }>;

export async function runFieldRequest(
    request: FieldRequest,
    context: Parameters<typeof fieldTools>[1],
    {
        client,
        controller,
        pool,
        preparation,
        snapshot,
        pinRevision,
    }: {
        client: Parameters<typeof runAssistant>[0];
        controller: AbortController;
        pool: Pick<Pool, "run">;
        preparation: Pick<Preparation, "answer">;
        snapshot: Parameters<typeof runAssistant>[3];
        pinRevision(revision: number): void;
    },
): Promise<Result> {
    const { page, store, record, check, known, decisions } = context;
    // Recovery runs outside the local page task and has no write capability.
    // Do not let a slow or paused AI queue hold a live menu indefinitely.
    let remaining = 3;
    const { tools, write, fillBatch } = fieldTools(request, context, async (field, value, sample) => {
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
            count = await addRows(client, tools, request, available, () =>
                inspectPage(page, { action: "add", id: request.id, section: request.section }),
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
                answerContext: redact(store.preferences().answerContext?.trim() ?? ""),
                answer:
                    request.action === "draft" && request.jobId
                        ? (label, limit) => preparation.answer(request.jobId!, redact(label), limit)
                        : undefined,
                recordDraft:
                    record && request.action === "draft" && record.jobId === request.jobId
                        ? (label, draft) => void store.tracker.answer(record.id, { question: redact(label), draft })
                        : undefined,
                ...tools,
                preferences: () => (store.preferences().reuse ? store.readDetails() : undefined),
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
                    store.preferences().reuse
                        ? store
                              .answers()
                              .filter(semanticCandidate)
                              .map(({ id, question }) => ({ id, question }))
                        : [],
                fillField:
                    request.action === "fill"
                        ? async (field) => {
                              const commit = planSave(store, field, known.get(field.id), request, record?.jobId);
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
