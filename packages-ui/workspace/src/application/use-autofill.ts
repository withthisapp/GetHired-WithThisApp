/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Autofill
 */

import { useEffect, useLayoutEffect, useRef, useState, useEffectEvent, useCallback } from "react";
import type { Field } from "@get-hired/career-application";
import type { FormProps } from "./state.ts";
import type { FieldReview } from "./review.ts";
import { runBatch } from "./run-batch.ts";
import { pendingBatch } from "./batch.ts";

import { useScan } from "./use-scan.ts";
import { useAdvance } from "./use-advance.ts";

export function useAutofill({
    application,
    draft,
    update,
    assistant,
    answers,
    details,
    refreshDetails,
    busy,
    loading,
    run,
    setAutofilling,
}: Omit<FormProps, "saveDetails" | "autofilling" | "openDetails">) {
    const { materials: job, expired, posting, autofill: session, form } = application;
    const version = application.page?.version;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const active = useRef<AbortController | undefined>(undefined);
    const [sources, explain] = useState<string[]>([]);
    const [progress, report] = useState("");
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
    const cancel = useCallback(() => {
        if (active.current) {
            active.current.abort();
            active.current = undefined;
            assistant.cancel();
            setAutofilling(false);
        }
    }, [assistant, setAutofilling]);
    useLayoutEffect(() => {
        report("");
        warn("");
        explain([]);
        return cancel;
    }, [jobId, form, cancel]);

    async function start(target: Field[], seen = new Set<string>(), remaining = 100) {
        if (active.current || busy || !details || answers.error || !answers.ready || !scan?.token || !fresh) {
            return;
        }
        if (target.length > remaining) {
            application.stopAutofill();
            warn("Autofill paused after scanning up to 100 fields. Review this step before restarting.");
            return;
        }
        const controller = (active.current = new AbortController());
        invalidate();
        setAutofilling(true);
        warn("");

        try {
            const batch = await runBatch(
                target,
                { draft, details, answers: answers.items, update, application, scan, seen },
                {
                    run: (input) => assistant.run(input),
                    begin: application.tracking.begin,
                    jobId,
                    signal: controller.signal,
                    report,
                    log: (lines) => void setLog((previous) => [...previous, ...lines].slice(-100)),
                },
            );
            controller.signal.throwIfAborted();
            if (batch.paused) {
                application.stopAutofill();
                report("");
                warn(batch.reason);
                return;
            }
            const { result } = batch;
            explain((previous) => [...previous, ...result.reasons].slice(-100));
            const summary =
                "Latest batch · " + result.filled + (result.filled === 1 ? " field filled." : " fields filled.");
            report(summary + (result.attached ? " Resume attached." : "") + " Check the site before continuing.");
            warn(
                result.issue ||
                    (batch.local ? "Local autofill only. Save or unlock your OpenAI API key for Luna and Sol." : ""),
            );
            if (result.issue) {
                seen.add("review");
            }
            application.startAutofill(
                result.jobId,
                seen,
                remaining - target.length,
                (session?.filled ?? 0) + result.filled,
                scan.frame,
            );
        } catch {
            if (!controller.signal.aborted) {
                application.stopAutofill();
                report("");
                warn("Could not finish autofill. Check the site before trying again.");
            }
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setAutofilling(false);
            }
        }
    }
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
        if (!session && !(application.canStart && (settings?.autoStart || application.fromPosting) && scan.platform)) {
            return;
        }
        const target = pendingBatch(scan, session?.seen, job?.history);
        if (target) {
            void begin(target, session?.seen, session?.remaining);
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
        application.canStart,
        application.fromPosting,
        application.tracking.duplicate,
        application.tracking.ready,
        settings?.autoStart,
        settings?.upload,
    ]);

    useAdvance({
        session,
        scan,
        active,
        assistant,
        report,
        warn,
        enabled: fresh && !!settings?.autoNext && !busy && !loading,
    });

    async function applyEdits(edited: FieldReview["prepared"]) {
        if (active.current || busy) {
            return;
        }
        const controller = (active.current = new AbortController());
        setAutofilling(true);
        let filled = 0;
        try {
            for (const { field, value, plan } of edited) {
                if (controller.signal.aborted || plan.blocked) {
                    return;
                }
                const result = await run({ action: "fill", id: field.id, value, ...plan.save });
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
            if (controller.signal.aborted) {
                return;
            }
            report(filled + " of " + edited.length + " answers filled. Check the site.");
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setAutofilling(false);
            }
        }
    }

    return { scan, fresh, scanError, sources, progress, issue, log, jobId, applyEdits, start, cancel, report, warn };
}
