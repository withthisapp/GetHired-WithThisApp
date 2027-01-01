/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description State
 */

import type { Lifetime } from "@get-hired/career-profile/answers";
import type { Mapping, Remember } from "@get-hired/career-application";
import { useLayoutEffect, useState } from "react";

import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { Details } from "@get-hired/career-profile";
import type { FormSession } from "../applications.ts";

export type Scan = Extract<Result, { kind: "fields" }>;
export interface ApplicationDraft {
    key: string;
    remember: Record<string, Remember | undefined>;
    memory: Record<
        string,
        { until?: string; limit?: string; lifetime?: Lifetime | undefined; replace?: string | undefined }
    >;
    matches: Record<string, Mapping>;
    edits: Record<string, string>;
    rows: Record<string, number>;
    text?: string;
    letter?: { id: string; text: string } | undefined;
    jobId?: string | undefined;
    manual?: boolean;
}

export interface AutofillInputs {
    error: string;
    application: FormSession;
    setAutofilling(active: boolean): void;
    draft: ApplicationDraft;
    update: UpdateDraft;
    assistant: Pick<AssistantAPI, "run" | "cancel">;
    answers: SavedAnswers;
    details?: Details | null | undefined;
    saveDetails: ContactInfo["save"];
    refreshDetails: ContactInfo["load"];
    busy: boolean;
    loading: boolean;
    run(request: Request, signal?: AbortSignal): Promise<Result>;
}

export interface FormProps extends Pick<
    AutofillInputs,
    "application" | "draft" | "update" | "answers" | "details" | "busy" | "loading" | "run"
> {
    autofilling: boolean;
    openDetails(): void;
}

export type DraftCache = Map<number, ApplicationDraft>;
export type UpdateDraft = (patch: Partial<ApplicationDraft>) => void;

function empty(key: string, jobId?: string): ApplicationDraft {
    return { key, jobId, edits: {}, rows: {}, remember: {}, memory: {}, matches: {} };
}
// The parent keys the controller by document and URL. Keep only the latest
// committed draft for each tab, including unsaved scope and model decisions.
export function useApplicationDraft(cache: DraftCache, tabId: number, key: string, jobId?: string) {
    const [draft, set] = useState(() => {
        const prior = cache.get(tabId);
        return prior?.key === key ? prior : empty(key, jobId);
    });
    useLayoutEffect(() => {
        if (jobId && draft.jobId !== jobId) {
            set(draft.jobId ? { ...empty(key, jobId), matches: draft.matches } : { ...draft, jobId });
        } else {
            cache.set(tabId, draft);
        }
    }, [draft, cache, tabId, jobId, key]);
    const update: UpdateDraft = (patch) => void set((prev) => ({ ...prev, ...patch }));
    return { draft, update };
}
