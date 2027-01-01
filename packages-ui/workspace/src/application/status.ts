/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Status
 */

import type { AutofillInputs, Scan } from "./state.ts";
import { letterSlot } from "./batch.ts";

// Both surfaces describe the last scan. Session state controls future actions.
export function applicationStatus(
    application: AutofillInputs["application"],
    scan: Scan | undefined,
    {
        working,
        progress,
        stage,
        advancing,
        profileReady,
        scanError,
        problem,
        reviewLetter,
    }: {
        working: boolean;
        progress: string;
        stage: string;
        advancing: boolean;
        profileReady: boolean;
        scanError: boolean;
        problem: string;
        reviewLetter: boolean;
    },
) {
    const { tracking, paused } = application;
    const fields = scan?.fields.filter((f) => !f.appendable || f.unverified) ?? [];
    const slot = scan && letterSlot(scan);
    const hasDraft = !!(slot && reviewLetter && application.materials?.letter);
    const questions = fields.filter((f) => f.required || f.unverified);
    const items = questions.map(({ id, label }) => ({ id, label }));
    if (scan?.resume && scan.resumeRequired) {
        const before = scan.fields.slice(0, scan.resumeIndex ?? 0).filter((f) => questions.includes(f)).length;
        items.splice(before, 0, { id: scan.resume, label: "Resume" });
    }
    const required = fields.filter((f) => f.required).length;
    const done =
        (scan?.requiredComplete ?? 0) +
        Number(!!scan?.resumeRequired && !!scan.resumeStatus && scan.resumeStatus !== "review");
    const expected =
        done + required + Number(!!scan?.resumeRequired && (!!scan.resume || scan.resumeStatus === "review"));
    const unavailable = !!(tracking.duplicate || !tracking.ready || !profileReady || !scan || scanError);
    const checkUpload = [scan?.resumeStatus, scan?.letterStatus].some((receipt) => receipt && receipt !== "confirmed");
    const ready = !checkUpload && !!scan?.final && !scan.blocked && !items.length && !hasDraft && !unavailable;
    function summary(): [string, string] {
        if (tracking.duplicate) {
            return ["Already applied", "Check application history"];
        }
        if (advancing) {
            return ["Continuing…", "Next step"];
        }
        if (working) {
            return [stage, progress || "Checking fields"];
        }
        if (scanError || !profileReady || tracking.error) {
            return ["Needs attention", problem || "Check application details"];
        }
        if (!scan || !tracking.ready) {
            return ["Checking…", "Reading the application"];
        }
        if (hasDraft) {
            return ["Review letter", "Open your cover letter draft"];
        }
        if (checkUpload && !items.length && !problem) {
            return ["Check upload", "Verify the file on the site"];
        }
        if (ready && !problem) {
            return ["Ready to review", paused ? "Autofill paused · Submit on the site" : "Submit on the site"];
        }
        if (paused) {
            return ["Paused", problem || "Resume when ready"];
        }
        if (items.length) {
            return [items.length + " left", "Check required or unverified fields"];
        }
        if (problem || scan.blocked) {
            return ["Check form", problem || "Review the site"];
        }
        return ["Step checked", "Review on the site"];
    }
    const [title, detail] = summary();
    return { title, detail, fields, items, required, done, expected, slot, hasDraft, ready, working, unavailable };
}
