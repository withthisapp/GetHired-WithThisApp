/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Batch
 */

import type { Field, AddRow, HistoryEntry, Materials } from "@get-hired/career-application";
import type { Scan } from "./state.ts";

// A site may rebuild its controls after every change. Only a fresh scan can
// authorize a write, but a replacement alone must not trigger another AI call.
export function fieldKey(field: Field, step?: string) {
    return JSON.stringify([
        step,
        field.section,
        field.row,
        field.kind,
        field.label,
        field.autocomplete,
        field.group,
        field.help,
        field.limit,
        field.custom ? [] : field.options.map((o) => o.text),
    ]);
}

type History = readonly Pick<HistoryEntry, "kind">[];

export function missingRows(button: AddRow, history: History) {
    const total = history.filter((entry) => entry.kind === button.section).length;
    return { total, count: Math.min(20, total - button.count) };
}

// Automatic additions require an unambiguous control. Manual review can present all of them.
export function pendingRows(scan: Scan, seen?: ReadonlySet<string>, history: History = scan.history ?? []) {
    return scan.add.flatMap((button) => {
        const key = JSON.stringify([scan.step, "add", button.section]);
        const { count } = missingRows(button, history);
        if (count < 1 || seen?.has(key) || scan.add.filter((other) => other.section === button.section).length !== 1) {
            return [];
        }
        return [{ key, button, count }];
    });
}

export function pendingUpload(scan: Scan, seen?: ReadonlySet<string>, documents = false) {
    const key = JSON.stringify([scan.step, "resume"]);
    if (!scan.resume || (!documents && !scan.settings?.upload) || seen?.has(key)) {
        return undefined;
    }
    return { key, id: scan.resume };
}

export function emptyResume(job: Materials) {
    const { entries, skills } = job.report.selection;
    return !entries.length && !skills.length;
}

// An empty array still starts a batch for row additions, uploads or a new step.
// An absent batch means the observer should wait for another scan.
export function pendingBatch(scan: Scan, seen?: ReadonlySet<string>, history?: Scan["history"], documents = false) {
    const target = scan.fields.filter((field) => !seen?.has(fieldKey(field, scan.step)));
    const add = pendingRows(scan, seen, history);
    const attach = pendingUpload(scan, seen, documents);
    // Workday mounts its file input after changing the heading. Do not
    // plan an empty batch against the temporary, incomplete document.
    const newStep =
        seen && scan.platform && scan.platform !== "Workday" && !seen.has(JSON.stringify(["step", scan.step]));
    const completeStep = !seen && documents && scan.next;
    return target.length || add.length || attach || newStep || completeStep ? target : undefined;
}
