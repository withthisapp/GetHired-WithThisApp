/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Use Autofill
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Field } from "@get-hired/career-application";
import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { Details } from "@get-hired/career-profile";
import type { useApplications } from "../applications.ts";
import type { PanelDraft, UpdateDraft } from "./state.ts";
import type { reviewFields } from "./review.ts";
import { autofill, fieldKey, type Scan } from "./autofill.ts";

export interface FormProps {
    application: ReturnType<typeof useApplications>; autofilling: boolean; setWorking(active: boolean): void;
    draft: PanelDraft; update: UpdateDraft; assistant: AssistantAPI; answers: SavedAnswers;
    details?: Details | null; saveDetails: ContactInfo["save"]; refreshDetails: ContactInfo["load"]; busy: boolean; loading: boolean; run(request: Request): Promise<Result>; openDetails(): void;
}

export function useAutofill({ application, draft, update, assistant, answers, details, refreshDetails, busy, loading, run, setWorking }: FormProps) {
    const { materials: job, expired, posting, autofill: session, form } = application;
    const version = application.page?.version;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const active = useRef<AbortController | undefined>(undefined);
    const [sources, explain] = useState<string[]>([]);
    const [progress, report] = useState("");
    const [log, setLog] = useState<string[]>([]);
    const [issue, warn] = useState("");
    const [scan, show] = useState<Scan>();
    const [fresh, mark] = useState(false);
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [scanError, setScanError] = useState(false);
    useEffect(() => {
        if (loading || busy) { mark(false); return; }
        let disposed = false;
        async function refresh() {
            const result = await assistant.run({ action: "scan" }).catch(() => undefined);
            if (result?.kind === "fields") {
                if (result.learnedDetails) await refreshDetails();
                if (result.learned || result.conflicts) await answers.refresh();
            }
            if (disposed) return;
            setScanError(result?.kind !== "fields");
            if (result?.kind === "fields") {
                if (result.conflicts) report("Your answer changed. Review the conflict in My details → Application preferences before reuse.");
                else if (result.changedDetails) report("Your entry differs from My details. Open My details to update it.");
                else if (result.learned || result.learnedDetails) report("Remembered your changes locally. Review or remove them in My details.");
            }
            show(result?.kind === "fields" ? result : undefined);
            mark(result?.kind === "fields");
        }
        void refresh();
        return () => { disposed = true; };
    }, [assistant, loading, busy, version]);

    function cancel() {
        if (active.current) {
            active.current.abort();
            active.current = undefined;
            assistant.cancel();
            setWorking(false);
        }
    }
    useLayoutEffect(() => {
        report("");
        warn("");
        explain([]);
        return cancel;
    }, [jobId, form, assistant]);

    async function start(target: Field[], seen = new Set<string>(), remaining = 100) {
        if (active.current || busy || !details || answers.error || !answers.ready || !scan?.token || !fresh) return;
        if (target.length > remaining) {
            application.stopAutofill();
            warn("Autofill paused after scanning up to 100 fields. Review this step before restarting.");
            return;
        }
        const controller = active.current = new AbortController();
        mark(false);
        setWorking(true);
        warn("");
        seen.add(JSON.stringify(["step", scan.step]));
        for (const field of target) seen.add(fieldKey(field, scan.step));
        async function request(input: Request, status: string) {
            controller.signal.throwIfAborted();
            report(status);
            const result = await assistant.run(input);
            if (result.kind === "matches" && !controller.signal.aborted) {
                const lines = target.flatMap(field => {
                    const item = result.decisions?.[field.id];
                    if (!item) return [];
                    const mapping = result.matches[field.id];
                    const source = item.context ? [item.context.kind, item.context.country, item.context.rechecked && "Rechecked", item.context.approved ? "Conditions match" : "Needs review"].filter(Boolean).join(" · ") : item.column ?? (typeof mapping === "object" ? mapping.confirm ? "Confirm saved answer" : "Saved answer" : mapping);
                    const confidence = Math.round((typeof mapping === "object" && item.reuse || item.confidence) * 100) + "%";
                    const lifetime = item.lifetime === "always" ? "No expiry" : item.lifetime && item.lifetime + " days";
                    const route = item.source && item.source !== "saved_answer" && item.sourceConfidence !== undefined ?
                        item.source.replaceAll("_", " ") + " " + Math.round(item.sourceConfidence * 100) + "%" : undefined;
                    return [[field.label, source, confidence, route,
                        item.relation, item.reuse && mapping === "ask" && "Reuse declined", item.scope, lifetime, item.cached && "Cached"].filter(Boolean).join(" · ")];
                });
                setLog(previous => [...previous, ...lines].slice(-100));
            }
            controller.signal.throwIfAborted();
            return result;
        }
        try {
            const plan = await request({ action: "plan", token: scan.token, job: !!jobId }, "Luna is checking this application step…");
            if (plan.kind !== "plan" || plan.action !== "fill_fields") {
                application.stopAutofill();
                report("");
                warn(plan.kind === "error" ? plan.message : plan.kind === "plan" && plan.action === "wait_for_login" ?
                    "Sign in on the site if required, then continue." : plan.kind === "plan" && plan.action === "ready_to_submit" ?
                        "Review the application and submit it yourself." : "Review this step on the site before continuing.");
                return;
            }
            await application.tracking.begin(scan.heading || "Application form", scan.frame);
            controller.signal.throwIfAborted();
            const result = await autofill(target, { draft, details, answers: answers.items, request, update, application, scan, seen, plan });
            controller.signal.throwIfAborted();
            explain(previous => [...previous, ...result.reasons].slice(-100));
            const summary = "Latest batch · " + result.filled + (result.filled === 1 ? " field filled." : " fields filled.");
            report(summary + (result.attached ? " Resume attached." : "") + " Check the site before continuing.");
            warn(result.issue || (plan.local ? "Local autofill only. Save or unlock your OpenAI API key for Luna and Sol." : ""));
            if (result.issue) seen.add("review");
            application.startAutofill(result.jobId, seen, remaining - target.length, (session?.filled ?? 0) + result.filled, scan.frame);
        } catch {
            if (!controller.signal.aborted) {
                application.stopAutofill();
                report("");
                warn("Could not finish autofill. Check the site before trying again.");
            }
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setWorking(false);
            }
        }
    }
    useEffect(() => {
        if (!scan || !fresh || loading || busy || !details || answers.error || !answers.ready) return;
        if (session && session.frame !== scan.frame) {
            application.stopAutofill();
            warn("The form moved to a different frame. Check the site before restarting autofill.");
            return;
        }
        if (application.tracking.duplicate || !application.tracking.ready) return;
        if (!session && !(application.canStart && (settings?.autoStart || application.fromPosting) && scan.platform)) return;
        const target = fields.filter(field => !session?.seen.has(fieldKey(field, scan.step)));
        const add = adding.some(button => !session?.seen.has(JSON.stringify([scan.step, "add", button.section])) &&
            adding.filter(b => b.section === button.section).length === 1 &&
            (job?.history ?? scan.history ?? []).filter(entry => entry.kind === button.section).length > button.count);
        const attach = settings?.upload && scan.resume && !session?.seen.has(JSON.stringify([scan.step, "resume"]));
        if (target.length || add || attach || session && !session.seen.has(JSON.stringify(["step", scan.step]))) void start(target, session?.seen, session?.remaining);
    }, [session, scan, fresh, job, busy, loading, details, answers.error, answers.ready, application.canStart, application.fromPosting, application.tracking.duplicate, application.tracking.ready]);

    const next = scan?.next;
    useEffect(() => {
        if (!session || session.frame !== scan?.frame || !fresh || !settings?.autoNext || !next || busy || loading || active.current || session.seen.has("review")) return;
        const key = JSON.stringify([scan?.step, "next"]);
        if (session.seen.has(key) || session.remaining <= 0) return;
        report("Continuing to the next step in 2 seconds…");
        let deciding = false;
        const timer = setTimeout(async () => {
            deciding = true;
            session.seen.add(key);
            const result = await assistant.run({ action: "next", id: next }).catch(() => undefined);
            deciding = false;
            if (result?.kind !== "progress") warn("Check this step and continue manually.");
            report("");
        }, 2000);
        return () => { clearTimeout(timer); if (deciding) assistant.cancel(); };
    }, [session, fresh, settings?.autoNext, next, busy, loading, scan?.step, scan?.frame, assistant]);
    async function applyEdits(edited: ReturnType<typeof reviewFields>["prepared"]) {
        if (active.current || busy) return;
        const controller = active.current = new AbortController();
        setWorking(true);
        let filled = 0;
        try {
            for (const { field, value, plan } of edited) {
                if (controller.signal.aborted || plan.blocked) return;
                const result = await run({ action: "fill", id: field.id, value, ...plan.save });
                if (result.kind !== "filled") { application.stopAutofill(); break; }
                filled++;
                if (result.saveFailed) { application.stopAutofill(); break; }
            }
            if (controller.signal.aborted) return;
            report(filled + " of " + edited.length + " answers filled. Check the site.");
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setWorking(false);
            }
        }
    }

    return { scan, fresh, scanError, sources, progress, issue, log, jobId, applyEdits, start, cancel, report, warn };
}
