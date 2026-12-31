/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Tracking
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { PageState, PageKind } from "@get-hired/browser-core";
import type { ApplicationSession } from "./application/session.ts";
import { conflictingJob } from "@get-hired/career-application/route";
import type { TrackSource, Tracked, Posting, Materials } from "@get-hired/career-application";
import { useEffect, useRef, useState, useEffectEvent } from "react";

type TrackingState = { match?: Tracked | undefined; similar?: boolean | undefined; error?: string };

export function useTracking(
    assistant: Pick<AssistantAPI, "track">,
    page: PageState | undefined,
    kind: PageKind | undefined,
    posting: Posting | undefined,
    job: Materials | undefined,
    session: ApplicationSession,
) {
    const journey = page?.journey;
    const pageId = page?.pageId;
    const { form } = session;
    const [state, set] = useState<TrackingState & { key: string }>({ key: "" });
    const sourceJob = job && (!posting || job.id !== posting.id) ? job : posting;
    const conflict = form && !!page && conflictingJob(new URL(page.url), sourceJob?.url);
    const source: TrackSource | undefined =
        page && kind && !conflict && (form || (sourceJob && kind === "ordinary"))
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
    const key = JSON.stringify([
        journey,
        pageId,
        session.scope?.external,
        source?.jobId,
        source?.url,
        kind === "submitted",
    ]);
    const active = state.key === key ? state : undefined;
    const match = active?.match;
    const duplicate =
        !!match && !active.similar && (match.applied !== null || !["Applying", "Saved"].includes(match.status));
    const [selected, select] = useState<string>();
    const generation = useRef(0);
    async function request(task: Promise<TrackingState>, checking = false) {
        const token = ++generation.current;
        const result = await task.catch((): TrackingState => ({ error: "Application history unavailable." }));
        if (generation.current === token) {
            if (checking && result.match && !result.similar) {
                session.reconcile(result.match.id);
            }
            set({ ...result, key });
            return result;
        }
        return undefined;
    }
    const synchronize = useEffectEvent(() => {
        if (journey === undefined || pageId === undefined) {
            return;
        }
        if (kind === "submitted") {
            const id = session.takeAttempt();
            if (id) {
                void request(assistant.track({ action: "confirm", id, pageId }));
            }
        } else if (source) {
            void request(assistant.track({ action: "check", source }), true);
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
        const exact = active?.similar ? undefined : match;
        const continuing = session.continuing(frame, exact?.id) ?? (exact?.status === "Saved" ? exact.id : undefined);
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
        if (result?.error || !result?.match) {
            throw new Error("Unable to track application");
        }
        session.bind(result.match.id, frame);
    }
    return {
        match,
        similar: active?.similar,
        error: conflict ? "Choose the matching job or clear the selected package." : active?.error,
        duplicate,
        begin,
        selected,
        select,
        ready: !conflict && (!source || (!!active && !active.error)),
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
            session.takeAttempt();
            void request(assistant.track({ action: "edit", id: match.id, status: "Applied" }));
        },
    };
}
