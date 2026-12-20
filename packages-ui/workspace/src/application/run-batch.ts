/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Run Batch
 */

import type { Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import { addLunaUsage } from "@get-hired/agent-settings";
import type { FormProps } from "./state.ts";
import type { AutofillStats } from "./session.ts";
import { decisionLog } from "./decision-log.ts";
import { autofill } from "./autofill.ts";
import { fieldKey } from "./batch.ts";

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

// Measure active work once, even when preparation and local fills overlap.
// Only field batches have write receipts. Uploads and navigation also return
// progress counts, but those do not represent answers.
export function measureAutofill(
    assistant: Pick<FormProps["assistant"], "run">,
    target: Field[],
    previous?: AutofillStats,
) {
    const started = performance.now();
    const stats = { requests: 0, milliseconds: 0, fields: 0, attempts: 0, verified: 0, ...previous };
    stats.fields += target.filter((field) => field.kind !== "file").length;
    return {
        async run(input: Request) {
            const result = await assistant.run(input);
            stats.requests += result.requests ?? 0;
            if (result.luna) {
                stats.luna = addLunaUsage(stats.luna, result.luna);
            }
            if (input.action === "batch") {
                stats.attempts += input.values.length;
                if (result.kind === "progress") {
                    stats.verified += result.count;
                }
            }
            return result;
        },
        snapshot() {
            return { ...stats, milliseconds: stats.milliseconds + (performance.now() - started) };
        },
    };
}

// Start tracking only after the page plan permits writes. Check cancellation
// again after each asynchronous boundary before continuing the batch.
export async function runBatch(
    target: Field[],
    inputs: BatchInputs,
    {
        run,
        begin,
        jobId,
        signal,
        report,
        log,
    }: {
        run: FormProps["assistant"]["run"];
        begin: FormProps["application"]["tracking"]["begin"];
        jobId: string | undefined;
        signal: AbortSignal;
        report(message: string, action: Request["action"]): void;
        log(lines: string[]): void;
    },
) {
    const { scan, seen } = inputs;
    const { token } = scan;
    if (!token) {
        throw new Error("Missing application step token");
    }
    seen.add(JSON.stringify(["step", scan.step]));
    for (const field of target) {
        seen.add(fieldKey(field, scan.step));
    }

    async function request(input: Request, status: string) {
        signal.throwIfAborted();
        report(status, input.action);
        const result = await run(input);
        signal.throwIfAborted();
        const lines = decisionLog(target, result);
        if (lines.length) {
            log(lines);
        }
        return result;
    }
    const plan = await request(
        { action: "plan", token, job: !!jobId, documents: inputs.documents },
        "Checking this application step…",
    );
    if (plan.kind !== "plan" || plan.action !== "fill_fields") {
        return { paused: true as const, reason: pauseMessage(plan) };
    }
    await begin(scan.heading || "Application form", scan.frame);
    signal.throwIfAborted();
    const result = await autofill(target, { ...inputs, request, plan });
    signal.throwIfAborted();
    return { paused: false as const, local: plan.local, result };
}
