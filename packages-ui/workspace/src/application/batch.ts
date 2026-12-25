/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Batch
 */

import {
    mayAdvance,
    fieldKey,
    documentCandidate,
    documentSlot,
    deferredLocationFields,
    type Field,
    type AddRow,
    type HistoryEntry,
    type Materials,
} from "@get-hired/career-application";
import { documentAccess } from "@get-hired/career-profile";
import type { TaskState } from "./session.ts";
import type { ApplicationDraft, Scan } from "./state.ts";

type History = readonly Pick<HistoryEntry, "kind">[];

export function missingRows(button: AddRow, history: History) {
    const total = history.filter((entry) => entry.kind === button.section).length;
    return { total, count: Math.min(20, total - button.count) };
}

// Automatic additions require an unambiguous control. Manual review can present all of them.
export function pendingRows(
    scan: Scan,
    outcomes?: ReadonlyMap<string, unknown>,
    history: History = scan.history ?? [],
) {
    return scan.add.flatMap((button) => {
        const key = JSON.stringify([scan.step, "add", button.section]);
        const { count } = missingRows(button, history);
        if (
            count < 1 ||
            outcomes?.has(key) ||
            scan.add.filter((other) => other.section === button.section).length !== 1
        ) {
            return [];
        }
        return [{ key, button, count }];
    });
}

export function pendingUpload(scan: Scan, outcomes?: ReadonlyMap<string, unknown>, documents = false) {
    const key = JSON.stringify([scan.step, "resume"]);
    if (!scan.resume || !documentAccess(scan.settings, documents).resume || outcomes?.has(key)) {
        return undefined;
    }
    return { key, id: scan.resume };
}

export function emptyResume(job: { report: { selection: Pick<Materials["report"]["selection"], "highlights"> } }) {
    return !job.report.selection.highlights.length;
}

export function letterSlot(scan: Scan) {
    return documentSlot(scan.fields, "letter");
}

interface Options {
    tasks?: TaskState | undefined;
    history?: Scan["history"];
    documents?: boolean;
    draft?: Pick<ApplicationDraft, "edits" | "remember">;
    hasOptionalValue?: (field: Field) => boolean;
}

// Derive work once per scan, before any paid plan or tracker mutation.
// Block automatic work on edited or ambiguous controls, but keep them in review.
export function pendingBatch(scan: Scan, { tasks, history, documents = false, draft, hasOptionalValue }: Options = {}) {
    const previous = tasks?.outcomes;
    const access = documentAccess(scan.settings, documents);
    const slot = access.letter === "skip" ? undefined : letterSlot(scan);
    const pending = scan.fields.filter(
        (field) =>
            !field.appendable &&
            !field.unverified &&
            (field.purpose !== "additional" || scan.settings?.additional) &&
            (field.purpose === "letter"
                ? field === slot
                : !field.siteOnly || (field.purpose === undefined && documentCandidate(field) && access.resume)) &&
            draft?.edits[field.id] === undefined &&
            (!draft || !Object.hasOwn(draft.remember, field.id)) &&
            !previous?.has(fieldKey(field, scan.step)) &&
            // A locally verified Next only permits known blank optional
            // controls. Do not plan another fill when none has a value.
            (!scan.next || field.required || !hasOptionalValue || hasOptionalValue(field)),
    );
    const deferred = deferredLocationFields(
        scan.fields.filter((field) => field.required || field.unverified || pending.includes(field)),
    );
    const fields = pending.filter((field) => !deferred.has(field.id));
    const row = pendingRows(scan, previous, history)[0];
    const upload = pendingUpload(scan, previous, documents);
    if (!fields.length && !row && !upload) {
        return;
    }
    const letter = slot && fields.includes(slot) ? slot : undefined;
    return { fields, row, upload, letter };
}

export type Batch = NonNullable<ReturnType<typeof pendingBatch>>;

export function canAdvance(scan: Scan, tasks: TaskState | undefined, automaticJob: boolean) {
    return (
        automaticJob &&
        mayAdvance(scan.settings, scan) &&
        (tasks?.counted.size ?? 0) < 100 &&
        !Array.from(tasks?.outcomes.values() ?? []).some((status) => status === "review" || status === "failed")
    );
}
