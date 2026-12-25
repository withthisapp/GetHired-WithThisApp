/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Job Observer
 */

import type { AssistantAPI, Result } from "@get-hired/agent-assistant";
import { applicationRoute, conflictingJob } from "@get-hired/career-application/route";
import type { JobSummary, Posting } from "@get-hired/career-application";
import type { PageContext } from "@get-hired/browser-core";

// Without a freshness flag, the selected job has not yet been loaded.
export interface Selection {
    id: string;
    stale?: boolean;
}

export interface Opening {
    tab: number;
    origin: string;
    jobId: string;
    path: string;
    manual?: boolean;
    automatic?: boolean;
    documents?: boolean;
}

interface JobUpdate {
    page: PageContext;
    posting: Posting | undefined;
    jobs: JobSummary[];
    entry: boolean | undefined;
    automaticJobId: string | undefined;
}

interface Observation {
    tab: number;
    url: string;
    signal: AbortSignal;
    run: AssistantAPI["run"];
    linked: Map<number, Posting>;
    applying: Set<number>;
    paused: Set<number>;
    opening: { current: Opening | undefined };
    selected: { current: Selection };
    update(context: JobUpdate, reset: boolean): void;
    accept(result: Result): void;
    fail(message: string, page?: PageContext): void;
}

export function createJobObserver({
    tab,
    url,
    signal,
    run,
    linked,
    applying,
    paused,
    opening,
    selected,
    update,
    accept,
    fail,
}: Observation) {
    const address = new URL(url);
    const host = address.hostname;
    const route = applicationRoute(url);
    let latest: PageContext | undefined;
    let previous: { id: string; revision: number; page: PageContext } | undefined;

    function normalize(view: PageContext) {
        if (view.kind === "application") {
            applying.add(tab);
        }
        if (view.kind === "submitted") {
            linked.delete(tab);
            applying.delete(tab);
            paused.delete(tab);
        }
        if (view.kind === "step" && !applying.has(tab) && !linked.has(tab) && !/\.myworkdayjobs\.com$/.test(host)) {
            view = { ...view, kind: "ordinary" };
        }

        return view;
    }

    async function loadSelection(jobs: JobSummary[]) {
        const { id, stale } = selected.current;
        const job = jobs.find((item) => item.id === id);
        if (!job || stale === !!job.stale) {
            return;
        }
        // A profile change or explicit selection can replace a pending load for the same job.
        const request = { id, stale: !!job.stale };
        selected.current = request;
        const result = await run({ action: "load", jobId: id }).catch(() => undefined);
        if (signal.aborted || selected.current !== request) {
            return;
        }
        if (result?.kind === "expired" || (result?.kind === "report" && result.materials)) {
            accept(result);
            return;
        }
        selected.current = { id };
        fail("Could not load job materials.");
    }

    function publish(view: PageContext, result: Extract<Result, { kind: "context" }>) {
        const { jobs, revision } = result;
        const last = linked.get(tab);
        const previousRoute = applicationRoute(last?.url);
        if ((route && previousRoute && previousRoute !== route) || conflictingJob(address, last?.url)) {
            linked.delete(tab);
        }
        const source = linked.get(tab);
        const form = view.kind === "application" || view.kind === "step";
        const posting = result.posting ?? (form ? source : undefined);
        const id = result.posting?.id ?? "";
        const reset =
            previous?.id !== id ||
            previous.revision !== revision ||
            previous.page.document !== view.document ||
            (previous.page.kind === "ordinary" && view.kind !== "ordinary") ||
            view.kind === "submitted";
        previous = { id, revision, page: view };
        if (reset) {
            if (result.posting) {
                linked.set(tab, result.posting);
            }

            selected.current = { id: id || (view.kind !== "ordinary" && source?.id) || "" };
        }
        update({ page: view, posting, jobs, entry: result.entry, automaticJobId: result.automaticJobId }, reset);
    }

    const disposed = () => signal.aborted;
    const isCurrent = (snapshot: PageContext) => !disposed() && latest === snapshot;
    return async function observe(snapshot: PageContext) {
        if (
            disposed() ||
            (latest &&
                (snapshot.version < latest.version ||
                    (snapshot.version === latest.version && snapshot.automatic === latest.automatic)))
        ) {
            return;
        }
        latest = snapshot;
        const view = normalize(snapshot);
        try {
            const result = await run({ action: "detect", version: view.version });
            if (!isCurrent(snapshot)) {
                return;
            }
            if (result.kind !== "context") {
                fail("Could not load job materials.", view);
                return;
            }
            const entry = opening.current;
            if (
                entry &&
                entry.tab === tab &&
                !entry.manual &&
                result.entry &&
                !result.posting &&
                url === entry.origin + entry.path + "/apply" &&
                view.kind === "ordinary"
            ) {
                entry.manual = true;
                const opened = await run(
                    { action: "open", jobId: entry.jobId },
                    entry.automatic ? entry.jobId : undefined,
                );
                if (opening.current === entry && !disposed() && opened.kind !== "progress") {
                    opening.current = undefined;
                }
                return;
            }

            publish(view, result);
            await loadSelection(result.jobs);
        } catch {
            if (isCurrent(snapshot)) {
                fail("Could not prepare this job.");
            }
        }
    };
}
