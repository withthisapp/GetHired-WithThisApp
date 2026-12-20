/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Session
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { LunaUsage } from "@get-hired/agent-settings";
import type { PageKind, PageState, TabInfo } from "@get-hired/browser-core";
import { differentJobs, externalJob } from "@get-hired/career-application/route";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

interface Scope {
    journey: number;
    origin: string;
    external: string;
    jobId: string | undefined;
}

interface Attempt extends Scope {
    id: string;
    frame: string | undefined;
}

interface Progress {
    seen: Set<string>;
    remaining: number;
    documents: boolean;
    frame: string | undefined;
}

export interface AutofillStats {
    requests: number;
    luna?: LunaUsage;
    milliseconds: number;
    fields: number;
    attempts: number;
    verified: number;
}

interface Snapshot extends Scope {
    active: Progress | undefined;
    stats: AutofillStats;
}

export function applicationScope(page: Pick<PageState, "url" | "journey">, jobId?: string): Scope {
    const url = new URL(page.url);
    return { journey: page.journey, origin: url.origin, external: externalJob(url), jobId };
}

export function continues(previous: Scope, current: Scope) {
    return (
        previous.journey === current.journey &&
        previous.origin === current.origin &&
        previous.jobId === current.jobId &&
        !differentJobs(previous.external, current.external)
    );
}

// The panel can disappear while a local save or a native write is pending.
// Only the current operation may publish completion or release the next one.
export function createFormRun(assistant: Pick<AssistantAPI, "cancel">) {
    let active: { controller: AbortController; finish(): void } | undefined;
    function cancel() {
        if (active) {
            const current = active;
            active = undefined;
            current.controller.abort();
            assistant.cancel();
            current.finish();
        }
    }
    async function execute<T>(work: (signal: AbortSignal) => Promise<T>, setBusy: (value: boolean) => void) {
        if (active) {
            return;
        }
        const current = { controller: new AbortController(), finish: () => void setBusy(false) };
        active = current;
        setBusy(true);
        try {
            return await work(current.controller.signal);
        } finally {
            if (active === current) {
                active = undefined;
                current.finish();
            }
        }
    }
    return {
        cancel,
        execute,
        get busy() {
            return !!active;
        },
    };
}

export function useApplicationSession(
    assistant: Pick<AssistantAPI, "cancel">,
    page: PageState | undefined,
    kind: PageKind | undefined,
    jobId: string | undefined,
    tabs?: TabInfo[],
) {
    const form = kind === "application" || kind === "step";
    const journey = page?.journey;
    const url = page?.url;
    const scope = useMemo(
        () =>
            journey !== undefined && url?.startsWith("https:") ? applicationScope({ journey, url }, jobId) : undefined,
        [journey, url, jobId],
    );
    const run = useMemo(() => createFormRun(assistant), [assistant]);
    const attempts = useRef(new Map<number, Attempt>());
    const [progress, setProgress] = useState<Snapshot>();
    const compatible = scope && progress && continues(progress, scope) ? progress : undefined;

    // A navigation temporarily clears the observation. Preserve a matching step
    // through loading, but never expose it to a different job, tab or origin.
    useLayoutEffect(() => {
        if (progress) {
            const location = scope && (kind ? scope : { ...scope, jobId: progress.jobId });
            if (!location || (kind && !form) || !continues(progress, location)) {
                setProgress(undefined);
            } else if (form && !progress.external && location.external) {
                // Even a review step with no writable fields can identify this job.
                setProgress({ ...progress, external: location.external });
            }
        }
        if (scope) {
            const previous = attempts.current.get(scope.journey);
            if (
                previous &&
                (differentJobs(previous.external, scope.external) || (form && !continues(previous, scope)))
            ) {
                attempts.current.delete(scope.journey);
            } else if (previous && form && !previous.external && scope.external) {
                previous.external = scope.external;
            }
        }
    }, [progress, scope, form, kind]);
    useLayoutEffect(() => {
        if (tabs) {
            for (const id of attempts.current.keys()) {
                if (!tabs.some((tab) => tab.journey === id)) {
                    attempts.current.delete(id);
                }
            }
        }
    }, [tabs]);

    return {
        scope,
        form,
        run,
        autofill: form ? compatible?.active : undefined,
        stats: form ? compatible?.stats : undefined,
        resume(next: Progress, stats: AutofillStats) {
            if (form && scope) {
                setProgress({ ...scope, active: next, stats, external: scope.external || compatible?.external || "" });
            }
        },
        recordAdvance(stats: AutofillStats) {
            setProgress((current) =>
                current?.active && current.active === compatible?.active ? { ...current, stats } : current,
            );
        },
        stop(stats = compatible?.stats) {
            run.cancel();
            // Retain only the numbers for the last run, never its write queue.
            setProgress(
                scope && form && stats
                    ? { ...scope, active: undefined, stats, external: scope.external || compatible?.external || "" }
                    : undefined,
            );
        },
        reconcile(id: string) {
            const prior = scope && attempts.current.get(scope.journey);
            if (prior && prior.id !== id) {
                attempts.current.delete(prior.journey);
                if (compatible) {
                    run.cancel();
                    setProgress(undefined);
                }
            }
        },
        continuing(frame: string | undefined, exact: string | undefined) {
            const prior = scope && attempts.current.get(scope.journey);
            if (prior && continues(prior, scope) && prior.frame === frame && (!exact || prior.id === exact)) {
                return prior.id;
            }
            return undefined;
        },
        bind(id: string, frame?: string) {
            if (scope) {
                const prior = attempts.current.get(scope.journey);
                const external = scope.external || (prior?.id === id && prior.external) || "";
                attempts.current.set(scope.journey, { ...scope, external, id, frame });
            }
        },
        takeAttempt() {
            if (!scope) {
                return;
            }
            const attempt = attempts.current.get(scope.journey);
            attempts.current.delete(scope.journey);
            if (attempt && attempt.origin === scope.origin && !differentJobs(attempt.external, scope.external)) {
                return attempt.id;
            }
            return undefined;
        },
    };
}

export type ApplicationSession = ReturnType<typeof useApplicationSession>;
