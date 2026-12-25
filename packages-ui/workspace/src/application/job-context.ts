/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Job Context
 */

import type { AssistantAPI, Result } from "@get-hired/agent-assistant";
import type { Materials, Posting, JobSummary } from "@get-hired/career-application";
import type { BrowserAPI, PageContext, PageState, TabInfo } from "@get-hired/browser-core";

import { useCallback, useEffect, useRef, useState } from "react";

import { createJobObserver, type Opening, type Selection } from "./job-observer.ts";

interface Context {
    entry?: boolean | undefined;
    automaticJobId?: string | undefined;
    jobs: JobSummary[];
    page?: PageContext;
    posting?: Posting | undefined;
    materials?: Materials | undefined;
    expired?: Posting | undefined;
    error?: string;
}

export function useJobContext(
    assistant: Pick<AssistantAPI, "run" | "cancel">,
    page: PageState | undefined,
    browser: Pick<BrowserAPI, "observe">,
    tabs?: TabInfo[],
) {
    const key = page && !page.loading && page.url.startsWith("https:") ? JSON.stringify([page.pageId, page.url]) : "";
    const tab = page?.journey;
    const [state, set] = useState<Context & { key: string }>({ key: "", jobs: [] });
    const linked = useRef(new Map<number, Posting>());
    const paused = useRef(new Set<number>());
    // Remember the last posting so Back does not immediately reopen the application.
    const opened = useRef(new Map<number, string>());

    const opening = useRef<Opening | undefined>(undefined);
    const applying = useRef(new Set<number>());
    // Snapshot the opener's selection when the child is created, even for background tabs.
    const seen = useRef(new Set<number>());
    useEffect(() => {
        if (!tabs) {
            return;
        }
        const open = new Set(tabs.map((t) => t.journey));
        for (const { journey, openerJourney } of tabs) {
            if (seen.current.has(journey) || !openerJourney) {
                continue;
            }
            const source = linked.current.get(openerJourney);
            if (source) {
                linked.current.set(journey, source);
            }
        }
        for (const id of seen.current) {
            if (!open.has(id)) {
                linked.current.delete(id);
                applying.current.delete(id);
                paused.current.delete(id);
                opened.current.delete(id);
            }
        }
        seen.current = open;
    }, [tabs]);
    const current = useRef("");

    const selected = useRef<Selection>({ id: "" });
    const accept = useCallback(
        (result: Result) => {
            if (current.current !== key || tab === undefined) {
                return;
            }
            if (result.kind === "expired") {
                selected.current = { id: result.posting.id, stale: true };
                linked.current.set(tab, result.posting);
                set((prev) => ({ ...prev, expired: result.posting, materials: undefined, error: "" }));
                return;
            }
            if (result.kind !== "report" || !result.materials) {
                return;
            }
            const materials = result.materials;
            const { id, employer, host, report } = materials;

            selected.current = { id, stale: false };
            linked.current.set(tab, {
                id,
                employer,
                host,
                title: report.title,
                description: materials.description,
                url: materials.url,
                location: materials.location,
            });
            set((prev) => ({
                ...prev,
                key,
                materials,
                expired: undefined,
                error: "",
                jobs: [{ id, employer, host, title: report.title }, ...prev.jobs.filter((job) => job.id !== id)],
            }));
        },
        [key, tab],
    );
    const pageId = page?.pageId;
    const url = page?.url;
    useEffect(() => {
        current.current = key;
        selected.current = { id: "" };
        set({ key, jobs: [] });
        if (!key || tab === undefined || pageId === undefined || !url) {
            return;
        }

        const lifecycle = new AbortController();
        const observe = createJobObserver({
            tab,
            url,
            signal: lifecycle.signal,
            run: (request, automaticJob) => assistant.run(request, automaticJob),
            linked: linked.current,
            applying: applying.current,
            paused: paused.current,
            opening,
            selected,
            accept,
            update(next, reset) {
                const prior = opened.current.get(tab);
                if (next.automaticJobId && prior && prior !== next.automaticJobId) {
                    opened.current.delete(tab);
                    paused.current.delete(tab);
                }
                set((prev) => ({
                    ...prev,
                    ...next,
                    ...(reset && { materials: undefined, expired: undefined, error: "" }),
                }));
            },
            fail(message, view) {
                set((prev) => ({ ...prev, ...(view && { page: view }), error: message }));
            },
        });
        const unsubscribe = browser.observe((id, observedURL, view) => {
            if (id === pageId && observedURL === url) {
                void observe(view);
            }
        });
        return () => {
            lifecycle.abort();
            unsubscribe();
            assistant.cancel();
        };
    }, [assistant, browser, key, tab, accept, pageId, url]);
    const context: Context = state.key === key ? state : { jobs: [] };
    function clearSelection(forget = false) {
        if (tab !== undefined) {
            linked.current.delete(tab);
        }
        selected.current = { id: "" };
        set((prev) => ({
            ...prev,
            expired: undefined,
            materials: undefined,
            error: "",
            jobs: forget ? prev.jobs.filter((j) => j.id !== (prev.materials?.id ?? prev.expired?.id)) : prev.jobs,
        }));
    }
    return { context, selected, accept, clearSelection, paused, opening, opened };
}
