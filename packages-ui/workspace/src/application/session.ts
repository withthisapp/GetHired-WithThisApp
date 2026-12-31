/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Session
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { ModelUsage } from "@get-hired/agent-settings";
import type { PageKind, PageState, TabInfo } from "@get-hired/browser-core";
import { differentJobs, externalJob } from "@get-hired/career-application/route";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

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

// Keep durable outcomes separate from transient DOM identities and navigation.
export type Outcome = "verified" | "selected" | "review" | "failed" | "skipped";
export function taskState(prior?: TaskState, retry = false): TaskState {
    const outcomes = new Map<string, Outcome>(prior?.outcomes);
    if (retry) {
        for (const [key, value] of outcomes) {
            if (value === "failed") {
                outcomes.delete(key);
            }
        }
    }
    return {
        outcomes,
        counted: new Set(prior?.counted),
        matched: new Set(prior?.matched),
        replaced: new Set(prior?.replaced),
        advanced: new Set(prior?.advanced),
    };
}
export interface TaskState {
    outcomes: Map<string, Outcome>;
    counted: Set<string>;
    matched: Set<string>;
    replaced: Set<string>;
    advanced: Set<string | undefined>;
}
export interface Progress {
    tasks: TaskState;
    documents: boolean;
    automaticJob: string | undefined;
    frame: string | undefined;
}

export interface AutofillStats {
    requests: number;
    usage?: ModelUsage;
    milliseconds: number;
    fields: number;
    attempts: number;
    verified: number;
}

export function emptyStats(): AutofillStats {
    return { requests: 0, milliseconds: 0, fields: 0, attempts: 0, verified: 0 };
}
interface Snapshot extends Scope {
    active: Progress | undefined;
    checkpoint?: Progress | undefined;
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

// A tab can change while a local save or a native write is pending.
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
    // Keep progress with the tab's journey. Only the active document may
    // issue native writes. Other tabs resume from a fresh scan on selection.
    const [sessions, setSessions] = useState(() => new Map<number, Snapshot>());
    const progress = journey === undefined ? undefined : sessions.get(journey);
    const setProgress = useCallback(
        (value: Snapshot | undefined) => {
            if (journey === undefined) {
                return;
            }
            setSessions((previous) => {
                const next = new Map(previous);
                if (value) {
                    next.set(journey, value);
                } else {
                    next.delete(journey);
                }
                return next;
            });
        },
        [journey],
    );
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
    }, [progress, scope, form, kind, setProgress]);
    useLayoutEffect(() => {
        if (tabs) {
            const open = new Set(tabs.map((tab) => tab.journey));
            setSessions((previous) =>
                [...previous.keys()].every((id) => open.has(id))
                    ? previous
                    : new Map([...previous].filter(([id]) => open.has(id))),
            );
            for (const id of attempts.current.keys()) {
                if (!open.has(id)) {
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
        checkpoint: form ? compatible?.checkpoint : undefined,
        resume(next: Progress, stats: AutofillStats) {
            if (form && scope) {
                setProgress({ ...scope, active: next, stats, external: scope.external || compatible?.external || "" });
            }
        },
        recordStats(owner: Progress, stats: AutofillStats) {
            if (journey === undefined) {
                return;
            }
            setSessions((previous) => {
                const current = previous.get(journey);
                // A late receipt belongs only to the run that dispatched it.
                if (!current || (current.active !== owner && current.checkpoint !== owner)) {
                    return previous;
                }
                return new Map(previous).set(journey, { ...current, stats });
            });
        },
        stop(stats = compatible?.stats, checkpoint = compatible?.active ?? compatible?.checkpoint) {
            run.cancel();
            // A checkpoint holds outcomes and limits, never a list of pending writes.
            setProgress(
                scope && form && (stats || checkpoint)
                    ? {
                          ...scope,
                          active: undefined,
                          stats: stats ?? emptyStats(),
                          checkpoint,
                          external: scope.external || compatible?.external || "",
                      }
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
