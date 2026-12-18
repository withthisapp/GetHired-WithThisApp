/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Applications
 */

import type { AssistantAPI, Result } from "@get-hired/agent-assistant";
import type { Materials, Posting, JobSummary } from "@get-hired/career-application";
import type { BrowserAPI, PageContext, PageState, TabInfo, TaskState } from "@get-hired/browser-core";
import { useTracking } from "./tracking.ts";
import { useEffect, useRef, useState } from "react";

interface Context {
    entry?: boolean;
    jobs: JobSummary[];
    page?: PageContext;
    posting?: Posting;
    materials?: Materials;
    expired?: Posting;
    error?: string;
}

export function useApplications(assistant: AssistantAPI, page: PageState | undefined, tasks: TaskState, browser: BrowserAPI, tabs?: TabInfo[]) {
    const key = page && !page.loading && page.url.startsWith("https:") ? JSON.stringify([page.pageId, page.url]) : "";
    const tab = page?.journey;
    const [state, set] = useState<Context & { key: string }>({ key: "", jobs: [] });
    const linked = useRef(new Map<number, string | Posting>());
    const [autofill, setAutofill] = useState<{ tab: number; origin: string; frame?: string; jobId: string; seen: Set<string>; remaining: number; filled: number }>();
    const paused = useRef(new Set<number>());
    const opening = useRef<{ tab: number; origin: string; jobId: string; path: string; manual?: boolean } | undefined>(undefined);
    const applying = useRef(new Set<number>());
    // Snapshot the opener's selection when the child is created, even for background tabs.
    const seen = useRef(new Set<number>());
    useEffect(() => {
        if (!tabs) return;
        const open = new Set(tabs.map(t => t.journey));
        for (const { journey, openerJourney } of tabs) {
            if (seen.current.has(journey) || !openerJourney) continue;
            const source = linked.current.get(openerJourney);
            if (source) linked.current.set(journey, source);
        }
        for (const id of seen.current) if (!open.has(id)) {
            linked.current.delete(id);
            applying.current.delete(id);
            paused.current.delete(id);
        }
        seen.current = open;
    }, [tabs]);
    const current = useRef("");
    const selected = useRef("");
    function accept(result: Result) {
        if (current.current !== key || tab === undefined) return;
        if (result.kind === "expired") {
            selected.current = result.posting.id;
            set(prev => ({ ...prev, expired: result.posting, materials: undefined, error: "" }));
            return;
        }
        if (result.kind !== "report" || !result.materials) return;
        const materials = result.materials;
        const { id, employer, host, report } = materials;
        selected.current = id;
        linked.current.set(tab, id);
        set(prev => ({
            ...prev, key, materials, expired: undefined, error: "",
            jobs: [{ id, employer, host, title: report.title }, ...prev.jobs.filter(job => job.id !== id)]
        }));
    }
    useEffect(() => {
        current.current = key;
        selected.current = "";
        set({ key, jobs: [] });
        if (!key || tab === undefined || !page) return;
        const pageId = page.pageId;
        const host = new URL(page.url).hostname;
        let disposed = false;
        let latest = 0;
        let notice: string | undefined;
        let previous: string | undefined;
        let previousKind: PageContext["kind"] | undefined;
        let lastRevision: number | undefined;
        let signature = "";
        const activeTab = tab;
        let loaded = "";
        async function inspect(view: PageContext) {
            const version = latest = view.version;
            if (view.kind === "application") applying.current.add(activeTab);
            if (view.kind === "submitted") {
                linked.current.delete(activeTab);
                applying.current.delete(activeTab);
                paused.current.delete(activeTab);
            }
            if (view.kind === "step" && !applying.current.has(activeTab) && !linked.current.has(activeTab) && !/\.myworkdayjobs\.com$/.test(host)) {
                view = { ...view, kind: "ordinary" };
            }
            const result = await assistant.run({ action: "detect", version });
            if (disposed || version !== latest) return;
            if (result.kind !== "context") {
                set(prev => ({ ...prev, page: view, error: "Could not load job materials." }));
                return;
            }
            const { jobs, revision } = result;
            const source = linked.current.get(activeTab);
            const entry = opening.current;
            if (entry && entry.tab === activeTab && !entry.manual && result.entry && !result.posting &&
                page!.url === entry.origin + entry.path + "/apply" && view.kind === "ordinary") {
                entry.manual = true;
                const opened = await assistant.run({ action: "open", jobId: entry.jobId });
                if (!disposed && opened.kind !== "progress") opening.current = undefined;
                return;
            }
            const form = view.kind === "application" || view.kind === "step";
            const posting = result.posting ?? (form && typeof source === "object" ? source : undefined);
            const id = result.posting?.id ?? "";
            const next = JSON.stringify([view, id, revision, jobs]);
            if (signature === next) return;
            signature = next;
            set(prev => ({ ...prev, page: view, posting, jobs, entry: result.entry }));
            const returning = previousKind === "ordinary" && view.kind !== "ordinary";
            previousKind = view.kind;
            if (previous !== id || lastRevision !== revision || returning || view.kind === "submitted") {
                lastRevision = revision;
                previous = id;
                if (result.posting) linked.current.set(activeTab, result.posting);
                selected.current = id || (view.kind !== "ordinary" && (typeof source === "string" ? source : source?.id)) || "";
                loaded = "";
                set(prev => ({ ...prev, materials: undefined, expired: undefined, error: "" }));
            }
            const saved = selected.current;
            const summary = jobs.find(job => job.id === saved);
            if (!saved || !summary || loaded === saved + summary.stale) return;
            loaded = saved + summary.stale;
            const cached = await assistant.run({ action: "load", jobId: saved });
            if (!disposed && selected.current === saved) accept(cached);
        }
        const unsubscribe = browser.observe((id, url, view) => {
            if (id !== pageId || url !== page.url || view.version < latest) return;
            if (view.version === latest && view.automatic === notice) return;
            notice = view.automatic;
            void inspect(view).catch(() => {
                if (!disposed) set(prev => ({ ...prev, error: "Could not prepare this job." }));
            });
        });
        return () => { disposed = true; unsubscribe(); assistant.cancel(); };
    }, [assistant, browser, key, tab]);
    const context: Context = state.key === key ? state : { jobs: [] };
    function detach(forget = false) {
        setAutofill(undefined);
        if (tab !== undefined) linked.current.delete(tab);
        selected.current = "";
        set(prev => ({
            ...prev, expired: undefined, materials: undefined, error: "",
            jobs: forget ? prev.jobs.filter(j => j.id !== (prev.materials?.id ?? prev.expired?.id)) : prev.jobs
        }));
    }
    const id = context.materials?.id ?? context.expired?.id ?? context.posting?.id;
    const item = id ? tasks.items.find(t => t.jobId === id) : undefined;
    const preparing = item?.status === "queued" || item?.status === "running";
    const error = !context.materials && item?.status === "failed" ? item.message : context.error;
    const kind = context.page?.kind;
    const origin = page?.url.startsWith("https:") ? new URL(page.url).origin : "";
    const form = kind === "application" || kind === "step";
    const tracking = useTracking(assistant, page, kind, context.expired ?? context.posting, context.materials, tabs);
    const intent = opening.current;
    const fromPosting = intent && intent.tab === tab && intent.origin === origin && id === intent.jobId &&
        page && ["/apply", "/application", "/apply/applyManually"].some(suffix => new URL(page.url).pathname === intent.path + suffix);
    const same = autofill && tab === autofill.tab && origin === autofill.origin;
    useEffect(() => {
        if (intent && (tab !== intent.tab || origin !== intent.origin || login || kind === "submitted" || id && intent.jobId !== id))
            opening.current = undefined;
        if (autofill && (!same || kind && !form || id && id !== autofill.jobId)) setAutofill(undefined);
    }, [autofill, same, kind, form, id, origin, tab, intent]);
    const login = kind === "sign-in" || kind === "register" || kind === "verify";
    const label = kind === "sign-in" ? "Sign in" : kind === "register" ? "Create account" : kind === "verify" ? "Verification needed" :
        kind === "submitted" ? "Applied" : kind === "application" || kind === "step" ? "Review & fill" :
            preparing ? "Preparing…" : context.materials && context.posting ? "Resume ready" :
                error ? "Review job" : context.posting ? "Prepare resume" : "Assistant";
    return {
        ...context, tracking, viewRecord(id: string) { tracking.select(id); browser.show("Applications"); }, login, label, preparing, error, accept, detach, form,
        fromPosting,
        async openApplication() {
            if (!context.posting || !context.entry || !page || tab === undefined || !origin || tracking.duplicate) return;
            const target = { tab, origin, jobId: context.posting.id, path: new URL(page.url).pathname.replace(/\/$/, "") };
            opening.current = target;
            paused.current.delete(tab);
            const result = await assistant.run({ action: "open", jobId: target.jobId });
            if (result.kind !== "progress" && opening.current === target) opening.current = undefined;
            return result;
        },
        canStart: tracking.ready && !tracking.duplicate && form && tab !== undefined && !paused.current.has(tab) && !autofill && !error &&
            (!selected.current || id === selected.current),
        autofill: same && form && (id ?? "") === autofill.jobId ? autofill : undefined,
        startAutofill(jobId: string, seen: Set<string>, remaining: number, filled: number, frame?: string) {
            opening.current = undefined;
            if (form && tab !== undefined && origin) {
                paused.current.delete(tab);
                setAutofill({ tab, origin, jobId, seen, remaining, filled, frame });
            }
        },
        stopAutofill() {
            opening.current = undefined;
            if (form && tab !== undefined) paused.current.add(tab);
            setAutofill(undefined);
        },
        cancel: () => { if (item) browser.task({ action: "cancel", id: item.id }); }
    };
}
