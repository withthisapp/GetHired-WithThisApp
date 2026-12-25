/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Run Batch
 */

import type { Batch } from "./batch.ts";
import { fieldKey, type Field } from "@get-hired/career-application";
import type { ApplicationTool, Request, Result } from "@get-hired/agent-assistant";
import { addModelUsage } from "@get-hired/agent-settings";
import type { AutofillInputs } from "./state.ts";
import { emptyStats, type AutofillStats } from "./session.ts";
import { decisionLog } from "./decision-log.ts";
import { autofill } from "./autofill.ts";

function pauseMessage(plan: Result) {
    if (plan.kind === "error") {
        return plan.message;
    }
    if (plan.kind === "plan" && plan.action === "wait_for_login") {
        return "Sign in on the site if required, then continue.";
    }
    if (plan.kind === "plan" && plan.action === "ready_to_submit") {
        return "Review the application and submit it yourself.";
    }
    return "Review this step on the site before continuing.";
}

type BatchInputs = Omit<Parameters<typeof autofill>[1], "plan" | "request">;

// Measure active work once across model calls and local writes.
// Text letters have write receipts too. Drafts and file selections are separate.
export function measureAutofill(
    assistant: Pick<AutofillInputs["assistant"], "run">,
    previous?: AutofillStats,
    automaticJob?: string,
) {
    const started = performance.now();
    const stats = previous ? { ...previous } : emptyStats();

    return {
        async run(input: Request) {
            const result = await assistant.run(input, automaticJob);
            stats.requests += result.requests ?? 0;
            if (result.usage) {
                stats.usage = addModelUsage(stats.usage, result.usage);
            }
            if (input.action === "letter" && result.kind === "document" && result.receipt === "text") {
                stats.attempts++;
                stats.verified++;
            }
            if (result.kind === "solved") {
                stats.attempts += result.attempted.length;
                stats.verified += result.verified.length;
            }
            if (input.action === "batch") {
                stats.attempts +=
                    input.values.length - (result.kind === "progress" ? (result.missing?.length ?? 0) : 0);
                if (result.kind === "progress") {
                    stats.verified += result.count;
                }
            }
            return result;
        },
        snapshot(considered: Field[] = []) {
            const fields = stats.fields + considered.filter((field) => field.kind !== "file").length;
            return { ...stats, fields, milliseconds: stats.milliseconds + (performance.now() - started) };
        },
    };
}

// Start tracking only after the page plan permits writes. Check cancellation
// again after each asynchronous boundary before continuing the batch.
export async function runBatch(
    target: Batch,
    inputs: BatchInputs,
    {
        run,
        begin,
        jobId,
        signal,
        report,
        log,
    }: {
        run: AutofillInputs["assistant"]["run"];
        begin: AutofillInputs["application"]["tracking"]["begin"];
        jobId: string | undefined;
        signal: AbortSignal;
        report(message: string, action: Request["action"]): void;
        log(lines: string[]): void;
    },
) {
    const { scan } = inputs;
    const { token } = scan;
    if (!token) {
        throw new Error("Missing application step token");
    }
    async function request(input: Request, status: string) {
        signal.throwIfAborted();
        report(status, input.action);
        const result = await run(input);
        if (signal.aborted && input.action === "solve" && result.kind === "solved") {
            for (const field of target.fields) {
                if (input.ids.includes(field.id) && !result.attempted.includes(field.id)) {
                    inputs.tasks.outcomes.delete(fieldKey(field, scan.step));
                }
            }
        }
        if (signal.aborted && input.action === "batch" && result.kind === "progress" && result.untouched) {
            // The paused checkpoint owns these reservations. Never update
            // the visible form or release an ambiguous write after cancel.
            const reserved = new Set(
                target.fields
                    .filter((field) => !result.untouched?.includes(field.id))
                    .map((field) => fieldKey(field, scan.step)),
            );
            for (const field of target.fields) {
                const key = fieldKey(field, scan.step);
                if (result.untouched.includes(field.id) && !reserved.has(key)) {
                    inputs.tasks.outcomes.delete(key);
                }
            }
        }
        signal.throwIfAborted();
        const lines = decisionLog(target.fields, result);
        if (lines.length) {
            log(lines);
        }
        return result;
    }
    const tools: ApplicationTool[] = [];
    const questions = target.fields.filter((f) => f !== target.letter);
    if (questions.length) {
        tools.push("questions");
    }
    if (target.row) {
        tools.push("history");
    }
    if (target.upload) {
        tools.push("resume");
    }
    if (target.letter) {
        tools.push("letter");
    }
    const plan = await request(
        { action: "plan", tools, token, job: !!jobId, documents: inputs.documents },
        "Checking this application step…",
    );
    if (plan.kind === "identified") {
        return { paused: false as const, local: false, result: { reasons: [], issue: "", considered: [] } };
    }
    if (plan.kind === "rescan") {
        const key = JSON.stringify(["plan", scan.step]);
        if (plan.step !== scan.step || inputs.tasks.replaced.has(key)) {
            return { paused: true as const, reason: "The site keeps changing this step. Review the form." };
        }
        inputs.tasks.replaced.add(key);
        return { paused: false as const, local: false, result: { reasons: [], issue: "", considered: [] } };
    }
    if (plan.kind !== "plan" || plan.action !== "fill_fields" || !plan.tool || !tools.includes(plan.tool)) {
        return { paused: true as const, reason: pauseMessage(plan) };
    }
    await begin(scan.heading || "Application form", scan.frame);
    signal.throwIfAborted();
    const letter = plan.tool === "letter" ? target.letter : undefined;
    const work: Batch = {
        fields: plan.tool === "questions" ? questions : [],
        row: plan.tool === "history" ? target.row : undefined,
        upload: plan.tool === "resume" ? target.upload : undefined,
        letter,
    };
    if (letter) {
        work.fields.push(letter);
    }
    log(["Next operation · " + plan.tool]);
    const result = await autofill(work, { ...inputs, request, plan });
    signal.throwIfAborted();
    return { paused: false as const, local: plan.local, result };
}
