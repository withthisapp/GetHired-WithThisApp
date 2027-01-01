/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Autofill
 */

import { useEffect, useLayoutEffect, useState, useEffectEvent, useRef } from "react";
import { mayApply, documentAccess } from "@get-hired/career-profile";
import { emptyStats, taskState, type Progress } from "./session.ts";
import type { Request, Result } from "@get-hired/agent-assistant";
import type { Details } from "@get-hired/career-profile";
import type { AutofillInputs } from "./state.ts";
import { batchValue, type FieldReview } from "./review.ts";
import { fieldKey, suggestField, type Field } from "@get-hired/career-application";
import { measureAutofill, runBatch } from "./run-batch.ts";
import { canAdvance, pendingBatch, type Batch } from "./batch.ts";

import { applicationStatus } from "./status.ts";
import { useScan } from "./use-scan.ts";
import { useAdvance } from "./use-advance.ts";

export function useAutofill({
    application,
    error,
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
}: AutofillInputs) {
    const { materials: job, expired, posting, autofill: session, form } = application;
    const version = application.page?.version;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const active = application.formRun;
    const [sources, explain] = useState<string[]>([]);
    const [progress, report] = useState("");
    const [stage, setStage] = useState("Checking form");
    const [log, setLog] = useState<string[]>([]);
    const [issue, warn] = useState("");
    const [local, setLocal] = useState(false);
    const pending = useRef<Progress | undefined>(undefined);

    const { scan, fresh, scanError, checking, invalidate } = useScan({
        assistant,
        paused: loading || busy,
        version,
        refreshDetails,
        refreshAnswers: answers.refresh,
        report,
    });
    const settings = scan?.settings;
    const automaticJob = mayApply(settings, application.autoFillJob && !!scan?.platform, scan?.frame)
        ? jobId
        : undefined;
    const revoked = !!session?.automaticJob && session.automaticJob !== automaticJob;
    const checkpoint = application.checkpoint;
    const saved =
        session ??
        (checkpoint &&
        checkpoint.frame === scan?.frame &&
        (!checkpoint.automaticJob || checkpoint.automaticJob === automaticJob)
            ? checkpoint
            : undefined);
    const documents = !revoked && (saved?.documents ?? ((!!automaticJob || application.documents) && !scan?.frame));
    const editingLetter = !!draft.letter && draft.letter.id === job?.letter?.id;
    const options = {
        history: job?.history,
        draft,
        documents,
        hasOptionalValue(field: Field) {
            const item = suggestField(
                field,
                draft.matches[field.id],
                undefined,
                draft.rows,
                answers.items,
                job,
                details,
                scan?.history,
                job ?? scan?.memoryJob,
            );
            return !!batchValue(item, settings?.reuse);
        },
    };
    const editsPending = scan?.fields.some(
        (f) => draft.edits[f.id] !== undefined || Object.hasOwn(draft.remember, f.id),
    );
    function pause() {
        application.stopAutofill(undefined, pending.current ?? session);
        report("");
    }
    useLayoutEffect(() => {
        report("");
        warn("");
        explain([]);
        setLog([]);
        setLocal(false);
        return active.cancel;
    }, [jobId, form, active]);

    async function start(attach = documents, scheduled?: Batch) {
        if (editingLetter) {
            return void warn("Save or discard your letter edits before starting autofill.");
        }
        if (active.busy || busy || !details || answers.error || !answers.ready || !scan?.token || !fresh) {
            return;
        }
        const tasks = taskState(saved?.tasks, !scheduled);
        const originJob = saved ? saved.automaticJob : automaticJob;
        const target = scheduled ?? pendingBatch(scan, { ...options, documents: attach, tasks });
        const current: Progress = {
            tasks,
            documents: attach,
            frame: scan.frame,
            automaticJob: scheduled ? originJob : undefined,
        };
        if (!target) {
            if (form && (!scan.final || scan.next)) {
                application.startAutofill(current, application.autofillStats ?? emptyStats());
            }
            return;
        }
        const keys = new Set([...tasks.counted, ...target.fields.map((f) => fieldKey(f, scan.step))]);
        if (keys.size > 100) {
            application.stopAutofill();
            warn("Autofill paused after scanning up to 100 fields. Review this step before restarting.");
            return;
        }
        invalidate();
        report("Checking the form…");
        if (!scheduled || !session) {
            warn("");
        }
        if (!saved) {
            explain([]);
            setLog([]);
        }
        setStage("Checking form");

        await active.execute(async (signal) => {
            pending.current = current;
            const meter = measureAutofill(assistant, saved && application.autofillStats, current.automaticJob);
            try {
                const batch = await runBatch(
                    target,
                    { draft, details, answers: answers.items, update, application, scan, tasks, documents: attach },
                    {
                        run: meter.run,
                        begin: application.tracking.begin,
                        jobId,
                        signal,
                        report(message, action) {
                            if (action === "letter") {
                                setStage("Cover letter…");
                            } else if (action === "draft") {
                                setStage("Writing…");
                            } else if (action === "analyze" || action === "refresh") {
                                setStage(scan.resume ? "Resume…" : "Reading job…");
                            } else if (
                                action === "batch" ||
                                action === "solve" ||
                                action === "upload" ||
                                action === "add"
                            ) {
                                setStage(action === "upload" ? "Attaching…" : "Filling…");
                            } else {
                                setStage(action === "plan" ? "Checking form" : "Matching answers");
                            }
                            report(message);
                        },
                        log: (lines) => void setLog((previous) => [...previous, ...lines].slice(-100)),
                    },
                );
                signal.throwIfAborted();
                if (batch.paused) {
                    application.stopAutofill(meter.snapshot(), current);
                    report("");
                    warn(batch.reason);
                    return;
                }
                const { result } = batch;
                explain((previous) => [...previous, ...result.reasons].slice(-100));
                report("");
                setLocal(!!batch.local);
                if (result.issue) {
                    warn(result.issue);
                }
                application.startAutofill(current, meter.snapshot(result.considered));
            } catch {
                if (signal.aborted) {
                    application.recordStats(current, meter.snapshot());
                } else {
                    application.stopAutofill(meter.snapshot(), current);
                    report("");
                    warn("Could not finish autofill. Check the site before trying again.");
                }
            } finally {
                if (pending.current === current) {
                    pending.current = undefined;
                }
            }
        }, setAutofilling);
    }
    const automaticStart = !!(application.canStart && (application.fromPosting || automaticJob) && scan?.platform);
    // One decision for the current snapshot. Pending work always takes
    // precedence over Next, including on steps with only optional fields.
    const target =
        scan && (session || automaticStart) ? pendingBatch(scan, { ...options, tasks: session?.tasks }) : undefined;
    const advanceAllowed =
        !!scan &&
        !editsPending &&
        !editingLetter &&
        canAdvance(scan, session?.tasks, !!automaticJob && (!session || !!session.automaticJob));
    const retryable =
        !!scan &&
        (application.paused || (!!saved && [...saved.tasks.outcomes.values()].includes("failed"))) &&
        (!!pendingBatch(scan, { ...options, tasks: taskState(saved?.tasks, true) }) ||
            (application.paused && advanceAllowed && !saved?.tasks.advanced.has(scan.step)));
    const available =
        !loading &&
        !editingLetter &&
        !busy &&
        !!details &&
        !answers.error &&
        answers.ready &&
        !application.tracking.duplicate &&
        application.tracking.ready &&
        !scanError;
    const dispatch = useEffectEvent(() => {
        if (!scan || !fresh || !available) {
            return;
        }
        if (revoked) {
            application.stopAutofill();
            warn("Autofill paused after your preferences changed.");
            return;
        }
        if (session && session.frame !== scan.frame) {
            application.stopAutofill();
            warn("The form moved to a different frame. Check the site before restarting autofill.");
            return;
        }
        if (target) {
            void start(documents, target);
        } else if (!session && automaticStart && advanceAllowed) {
            // An already completed intermediate step needs no fill plan.
            application.startAutofill({ tasks: taskState(), documents, automaticJob, frame: scan.frame }, emptyStats());
        }
    });
    useEffect(() => {
        // Workday mounts contact groups in several waves. Wait for a
        // quiet initial scan before asking the planner about a partial step.
        if (!session && automaticStart && scan.platform === "Workday" && fresh && available) {
            const timer = setTimeout(() => void dispatch(), 800);
            return () => void clearTimeout(timer);
        }
        dispatch();
        return undefined;
    }, [scan, session, fresh, available, automaticStart, documents, job, advanceAllowed, draft, details]);

    const advancing = useAdvance({
        session,
        scan,
        active,
        assistant,
        application,
        report,
        warn,
        fresh,
        enabled: available && !revoked && !target && !checking && advanceAllowed,
    });

    async function applyEdits(edited: FieldReview["prepared"]) {
        if (active.busy || busy || !fresh) {
            return;
        }
        setStage("Filling application");
        report("Filling your answers…");
        let filled = 0;
        return active.execute(async (signal) => {
            for (const { field, value, plan, policy } of edited) {
                if (plan.blocked) {
                    return;
                }
                const result = await run(
                    { action: "fill", id: field.id, value, confirmed: policy.review ? true : undefined, ...plan.save },
                    signal,
                );
                if (signal.aborted) {
                    return;
                }
                if (result.kind !== "filled" || result.saveFailed) {
                    const count = filled + Number(result.kind === "filled");
                    const reason =
                        result.kind === "filled"
                            ? "Filled but could not save “" + field.label + "”. Check My details."
                            : "Check “" + field.label + "” on the site. Remaining answers were not sent.";
                    const message = count + " of " + edited.length + " filled. " + reason;
                    report("");
                    warn(message);
                    application.stopAutofill();
                    return message;
                }
                filled++;
                session?.tasks.outcomes.set(fieldKey(field, scan?.step), "verified");
            }
            report(filled + " of " + edited.length + " answers filled. Check the site.");
            return "";
        }, setAutofilling);
    }

    function saveCountry(data: Details, values: Extract<Request, { action: "batch" }>["values"]) {
        if (busy || active.busy || !fresh || !job) {
            return;
        }
        setStage("Saving country preferences");
        report("");
        return active.execute(async (signal) => {
            const stored = await saveDetails(data).catch(() => false);
            if (signal.aborted) {
                report(
                    stored
                        ? "Country preferences saved. Matching fields were not filled."
                        : "Could not save country preferences.",
                );
                return;
            }
            if (!stored) {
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
        if (!fresh || active.busy || busy) {
            const message = "Wait for the current form check to finish.";
            warn(message);
            return { kind: "error", message };
        }
        if (!["fill", "batch", "solve", "add", "upload", "letter"].includes(request.action)) {
            return run(request);
        }
        setStage(request.action === "upload" ? "Attaching PDF" : "Filling application");
        report("");
        warn("");
        const result = await active.execute((signal) => run(request, signal), setAutofilling);
        return result ?? { kind: "error", message: "Wait for the current action to finish." };
    }

    const starting = !!target && available;
    const state = applicationStatus(application, scan, {
        working: busy || starting || advancing,
        stage: busy ? stage : "Filling…",
        progress,
        advancing,
        profileReady: !!details && answers.ready && !answers.error,
        scanError,
        problem:
            error ||
            application.error ||
            application.tracking.error ||
            (retryable ||
            scan?.blocked ||
            scan?.fields.some((f) => f.unverified) ||
            scan?.resume ||
            scan?.fields.some((f) => f.purpose === "letter")
                ? issue
                : ""),
        reviewLetter: editingLetter || documentAccess(settings, documents).letter === "preview",
    });
    return {
        state,
        scan,
        fresh,
        scanError,
        starting,
        advancing,
        sources,
        progress,
        issue,
        log,
        jobId,
        applyEdits,
        run: runAction,
        start,
        local,
        documents,
        retryable,
        pause,
        retry() {
            if (available && fresh && retryable) {
                void start();
            }
        },
        async reveal(id: string) {
            if (!fresh || busy || active.busy) {
                return;
            }
            const result = await assistant.run({ action: "reveal", id }).catch(() => undefined);
            if (result?.kind !== "revealed") {
                warn("Could not locate the field. Check the site.");
            }
        },
        saveCountry,
        report,
        warn,
    };
}
