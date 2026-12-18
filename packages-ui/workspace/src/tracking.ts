/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Tracking
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { PageState, PageKind, TabInfo } from "@get-hired/browser-core";
import type { TrackSource, TrackerResult, Posting, Materials } from "@get-hired/career-application";
import { useEffect, useRef, useState, useEffectEvent } from "react";

export function useTracking(
    assistant: Pick<AssistantAPI, "track">,
    page: PageState | undefined,
    kind: PageKind | undefined,
    posting: Posting | undefined,
    job: Materials | undefined,
    tabs?: TabInfo[],
) {
    const journey = page?.journey;
    const pageId = page?.pageId;
    const form = kind === "application" || kind === "step";
    const pending = useRef(
        new Map<number, { id: string; jobId?: string | undefined; origin: string; frame?: string | undefined }>(),
    );
    const [state, set] = useState<TrackerResult & { key: string }>({ key: "" });
    const sourceJob = job && (!posting || job.id !== posting.id) ? job : posting;
    const source: TrackSource | undefined =
        page && kind && (form || (sourceJob && kind === "ordinary"))
            ? {
                  jobId: sourceJob?.id,
                  employer: sourceJob?.employer ?? "",
                  title:
                      sourceJob && "title" in sourceJob
                          ? sourceJob.title
                          : job?.report.title || new URL(page.url).hostname,
                  url: sourceJob?.url || page.url,
                  location: sourceJob?.location ?? "",
                  description: sourceJob?.description ?? "",
              }
            : undefined;
    const key = JSON.stringify([journey, pageId, source?.jobId, source?.url, kind === "submitted"]);
    const active = state.key === key ? state : undefined;
    const match = active?.match;
    const duplicate =
        !!match && !active.similar && (match.applied !== null || !["Applying", "Saved"].includes(match.status));
    const [selected, select] = useState<string>();
    const generation = useRef(0);
    useEffect(() => {
        if (!tabs) {
            return;
        }
        for (const id of pending.current.keys()) {
            if (!tabs.some((t) => t.journey === id)) {
                pending.current.delete(id);
            }
        }
    }, [tabs]);
    async function request(task: Promise<TrackerResult>) {
        const token = ++generation.current;
        const result = await task.catch((): TrackerResult => ({ error: "Application history unavailable." }));
        if (generation.current === token) {
            set({ ...result, key });
        }
        return result;
    }
    const synchronize = useEffectEvent(() => {
        if (journey === undefined || pageId === undefined) {
            return;
        }
        const current = pending.current.get(journey);
        if (kind === "submitted" && current) {
            pending.current.delete(journey);
            void request(assistant.track({ action: "confirm", id: current.id, pageId }));
        } else if (source) {
            if (current && current.jobId !== source.jobId) {
                pending.current.delete(journey);
            }
            void request(assistant.track({ action: "check", source }));
        }
    });
    useEffect(() => {
        synchronize();
        const current = generation;
        return () => {
            current.current++;
        };
    }, [key, assistant]);
    async function begin(step: string, frame?: string) {
        if (!source || !page || !form) {
            return;
        }
        const origin = new URL(page.url).origin;
        const prior = pending.current.get(page.journey);
        let continuing;
        if (prior && prior.jobId === source.jobId && prior.origin === origin && prior.frame === frame) {
            continuing = prior.id;
        } else if (!active?.similar && match?.status === "Saved") {
            continuing = match.id;
        } else {
            continuing = undefined;
        }
        const result = await request(
            assistant.track({
                action: "begin",
                source,
                pageId: page.pageId,
                step,
                frame,
                continuing,
                again: duplicate,
            }),
        );
        if (result.error || !result.match) {
            throw new Error("Unable to track application");
        }
        pending.current.set(page.journey, { id: result.match.id, jobId: source.jobId, origin, frame });
    }
    return {
        match,
        similar: active?.similar,
        error: active?.error,
        duplicate,
        begin,
        selected,
        select,
        ready: !source || (!!active && !active.error),
        available: !!source,
        save() {
            if (source) {
                void request(assistant.track({ action: "save", source }));
            }
        },
        markApplied() {
            if (!match || active.similar) {
                return;
            }
            if (journey !== undefined) {
                pending.current.delete(journey);
            }
            void request(assistant.track({ action: "edit", id: match.id, status: "Applied" }));
        },
    };
}
