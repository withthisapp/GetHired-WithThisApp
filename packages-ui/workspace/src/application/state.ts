/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description State
 */

import type { Lifetime } from "@get-hired/career-profile/answers";
import type { Mapping, Remember } from "@get-hired/career-application";
import { useLayoutEffect, useState } from "react";

export interface PanelDraft {
    key: string;
    remember: Record<string, Remember | undefined>;
    memory: Record<string, { until?: string; limit?: string; lifetime?: Lifetime; replace?: string }>;
    matches: Record<string, Mapping>;
    edits: Record<string, string>;
    rows: Record<string, number>;
    text?: string;
    jobId?: string;
    manual?: boolean;
}

export type DraftCache = Map<number, PanelDraft>;
export type UpdateDraft = (patch: Partial<PanelDraft>) => void;

// The parent keys the panel by document and URL. Keep only the latest
// committed draft for each tab, including unsaved scope and model decisions.
export function usePanelDraft(cache: DraftCache, tabId: number, key: string, jobId?: string) {
    function empty(): PanelDraft {
        return { key, jobId, edits: {}, rows: {}, remember: {}, memory: {}, matches: {} };
    }
    const [draft, set] = useState(() => {
        const prior = cache.get(tabId);
        return prior?.key === key ? prior : empty();
    });
    useLayoutEffect(() => {
        if (jobId && draft.jobId !== jobId) {
            set(draft.jobId ? { ...empty(), matches: draft.matches } : { ...draft, jobId });
        } else cache.set(tabId, draft);
    }, [draft, cache, tabId, jobId]);
    const update: UpdateDraft = patch => set(prev => ({ ...prev, ...patch }));
    return { draft, update };
}
