/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Selection
 */

import type { ResumeVersion } from "@get-hired/career-profile/resume";

// Reordering a selected experience must keep its bullet choices and wording.
export function entrySelection(
    current: Pick<ResumeVersion, "entries" | "highlights">,
    entries: string[],
    id: string,
    bullets: string[],
) {
    const included = entries.includes(id);
    if (current.entries.includes(id) === included) {
        return { entries };
    }
    const highlights = included
        ? [...current.highlights, ...bullets]
        : current.highlights.filter((key) => !bullets.includes(key));
    return { entries, highlights };
}

export function editVersion(version: ResumeVersion, patch: Partial<ResumeVersion>) {
    const next = { ...version, ...patch };
    if (next.rewrites) {
        next.rewrites = next.rewrites.filter((edit) => next.highlights.includes(edit.id));
    }
    return next;
}
