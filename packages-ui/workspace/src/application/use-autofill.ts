/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Autofill
 */

import { useEffect, useLayoutEffect, useState, useEffectEvent } from "react";
import type { Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import type { Details } from "@get-hired/career-profile";
import type { FormProps } from "./state.ts";
import type { FieldReview } from "./review.ts";
import { measureAutofill, runBatch } from "./run-batch.ts";
import { batchFields, pendingBatch } from "./batch.ts";

import { useScan } from "./use-scan.ts";
import { useAdvance } from "./use-advance.ts";

export function useAutofill({
    application,
    draft,
    update,
    assistant,
    answers,
    details,
    saveDetails,
    refreshDetails,
    busy,
    loading,
    run,
    setAutofilling,
}: Omit<FormProps, "autofilling" | "openDetails">) {
    const { materials: job, expired, posting, autofill: session, form } = application;
    const version = application.page?.version;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const active = application.formRun;
    const [sources, explain] = useState<string[]>([]);
    const [progress, report] = useState<string | number>("");
    const [stage, setStage] = useState("AI is working");
    const [log, setLog] = useState<string[]>([]);
    const [issue, warn] = useState("");

    const { scan, fresh, scanError, invalidate } = useScan({
        assistant,
        paused: loading || busy,
        version,
        refreshDetails,
        refreshAnswers: answers.refresh,
        report,
    });
    const settings = scan?.settings;
    const automaticJob = application.autoFillJob && !!scan?.platform && !scan.frame;
    const documents = session?.documents ?? ((automaticJob || application.documents) && !scan?.frame);
    useLayoutEffect(() => {
        report("");
        warn("");
        explain([]);
        return active.cancel;
    }, [jobId, form, active]);

    async function start(fields: Field[], attach = documents, seen = new Set<string>(), remaining = 100) {
        if (active.busy || busy || !details || answers.error || !answers.ready || !scan?.token || !fresh) {
            return;
        }
        const target = batchFields(scan, seen, fields);
        if (target.length > remaining) {
            application.stopAutofill();
            warn("Autofill paused after scanning up to 100 fields. Review this step before restarting.");
            return;
        }
        invalidate();
        report("Checking the form…");
        warn("");
        setStage("Checking application…");

        await active.execute(async (signal) => {
            const meter = measureAutofill(assistant, target, session ? application.autofillStats : undefined);
            try {
                const batch = await runBatch(
                    target,
                    { draft, details, answers: answers.items, update, application, scan, seen, documents: attach },
                    {
                        run: meter.run,
                        begin: application.tracking.begin,
                        jobId,
                        signal,
                        report(message, action) {
                            if (
                                action === "analyze" ||
                                action === "refresh" ||
                                action === "letter" ||
                                action === "draft"
                            ) {
                                setStage("Generating materials");
                            } else if (action === "batch" || action === "upload" || action === "add") {
                                setStage("Filling application");
                            } else {
                                setStage("AI is working");
                            }
                            report(message);
                        },
                        log: (lines) => void setLog((previous) => [...previous, ...lines].slice(-100)),
                    },
                );
                signal.throwIfAborted();
                if (batch.paused) {
                    application.stopAutofill(meter.snapshot());
                    report("");
                    warn(batch.reason);
                    return;
                }
                const { result } = batch;
                explain((previous) => [...previous, ...result.reasons].slice(-100));
                report(result.filled || "");
                warn(
                    result.issue ||
                        (batch.local
                            ? "Local autofill only. Save or unlock your OpenAI API key for Luna and Sol."
                            : ""),
                );
                if (result.issue) {
                    seen.add("review");
                }
                application.startAutofill(
                    {
                        seen,
                        remaining: remaining - target.length,
                        documents: attach,
                        frame: scan.frame,
                    },
                    meter.snapshot(),
                );
            } catch {
                if (!signal.aborted) {
                    application.stopAutofill(meter.snapshot());
                    report("");
                    warn("Could not finish autofill. Check the site before trying again.");
                }
            }
        }, setAutofilling);
    }
    const automaticStart = !!(
        application.canStart &&
        (settings?.autoStart || application.fromPosting || automaticJob) &&
        scan?.platform
    );
    const begin = useEffectEvent(start);
    const stop = useEffectEvent(application.stopAutofill);
    useEffect(() => {
        if (!scan || !fresh || loading || busy || !details || answers.error || !answers.ready) {
            return;
        }
        if (session && session.frame !== scan.frame) {
            stop();
            warn("The form moved to a different frame. Check the site before restarting autofill.");
            return;
        }
        if (application.tracking.duplicate || !application.tracking.ready) {
            return;
        }
        if (!session && !automaticStart) {
            return;
        }
        const target = pendingBatch(scan, session?.seen, job?.history, documents);
        if (target) {
            void begin(target, documents, session?.seen, session?.remaining);
        }
    }, [
        session,
        scan,
        fresh,
        job,
        busy,
        loading,
        details,
        answers.error,
        answers.ready,
        automaticStart,
        documents,
        application.tracking.duplicate,
        application.tracking.ready,
    ]);

    const advancing = useAdvance({
        session,
        scan,
        active,
        assistant,
        application,
        report,
        warn,
        enabled:
            fresh &&
            application.tracking.ready &&
            !application.tracking.duplicate &&
            (!!settings?.autoNext || automaticJob) &&
            !busy &&
            !loading &&
            !scan?.fields.some((f) => draft.edits[f.id] !== undefined || draft.remember[f.id]),
    });

    async function applyEdits(edited: FieldReview["prepared"]) {
        if (active.busy || busy) {
            return;
        }
        setStage("Filling application");
        report("Filling your answers…");
        let filled = 0;
        await active.execute(async (signal) => {
            for (const { field, value, plan, policy } of edited) {
                if (plan.blocked) {
                    return;
                }
                const result = await run(
                    {
                        action: "fill",
                        id: field.id,
                        value,
                        confirmed: policy.review ? true : undefined,
                        ...plan.save,
                    },
                    signal,
                );
                if (signal.aborted) {
                    return;
                }
                if (result.kind !== "filled") {
                    application.stopAutofill();
                    break;
                }
                filled++;
                if (result.saveFailed) {
                    application.stopAutofill();
                    break;
                }
            }
            report(filled + " of " + edited.length + " answers filled. Check the site.");
        }, setAutofilling);
    }

    function saveCountry(data: Details, values: Extract<Request, { action: "batch" }>["values"]) {
        if (busy || active.busy || !job) {
            return;
        }
        setStage("Saving country preferences");
        report("");
        return active.execute(async (signal) => {
            const saved = await saveDetails(data).catch(() => false);
            if (signal.aborted) {
                return;
            }
            if (!saved) {
                return void warn("Could not save. Check My details.");
            }
            warn("");
            if (values.length) {
                setStage("Filling application");
                await run({ action: "batch", jobId: job.id, values }, signal);
            } else {
                report("Country preferences saved. Check remaining questions.");
            }
        }, setAutofilling);
    }

    async function runAction(request: Request): Promise<Result> {
        if (!["fill", "batch", "add", "upload", "letter"].includes(request.action)) {
            return run(request);
        }
        if (busy || active.busy) {
            return { kind: "error", message: "Wait for the current action to finish." };
        }
        setStage(request.action === "upload" || request.action === "letter" ? "Attaching PDF" : "Filling application");
        report("");
        warn("");
        const result = await active.execute((signal) => run(request, signal), setAutofilling);
        return result ?? { kind: "error", message: "Wait for the current action to finish." };
    }

    return {
        scan,
        fresh,
        scanError,
        starting: automaticStart && !!pendingBatch(scan, undefined, job?.history, documents),
        advancing,
        stage,
        sources,
        progress,
        issue,
        log,
        jobId,
        applyEdits,
        run: runAction,
        start,
        saveCountry,
        report,
        warn,
    };
}
