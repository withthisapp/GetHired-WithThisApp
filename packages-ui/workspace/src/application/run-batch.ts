/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Run Batch
 */

import type { Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import type { FormProps } from "./state.ts";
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
        if (result.kind === "matches" && !signal.aborted) {
            const lines = decisionLog(target, result);
            log(lines);
        }
        signal.throwIfAborted();
        return result;
    }
    const plan = await request(
        { action: "plan", token, job: !!jobId, documents: inputs.documents },
        "Luna is checking this application step…",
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
