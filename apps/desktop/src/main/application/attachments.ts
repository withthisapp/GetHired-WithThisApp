/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Attachments
 */

import { isDeepStrictEqual } from "node:util";
import type { BrowserWindow, WebContents } from "electron";
import { compose, newVersion } from "@get-hired/career-profile/resume";
import type { CareerProfile } from "@get-hired/career-profile";
import { letterField, fieldPolicy, type Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";
import type { Operation } from "../controls/operation.ts";
import type { Preparation } from "../preparation.ts";
import { renderLetter, renderResume } from "../resume.ts";
import { coverLetter, currentCoverLetter } from "./work.ts";

type Attachment = Extract<Request, { action: "letter" | "upload" }>;

export async function attachDocument(
    request: Attachment,
    {
        page,
        parent,
        store,
        preparation,
        record,
        check,
        snapshot,
    }: {
        page: WebContents;
        parent: BrowserWindow;
        store: ReturnType<typeof openCareerStore>;
        preparation: Preparation;
        record: { jobId?: string | undefined; id: string } | undefined;
        check(): void;
        snapshot(): CareerProfile;
    },
): Promise<Result> {
    const inspect = () => inspectPage(page, { action: "scan" });
    // Both the one-job shortcut and automatic mode bind uploads to the active tracked job.
    const documents = request.documents && !!request.jobId && record?.jobId === request.jobId;
    // Once a native write starts, a lost response or a changed page is
    // a review item. Retrying preparation must never dispatch that write again.
    async function deliver(
        operation: Extract<Operation, { action: "fill" | "upload" }>,
        track: () => void,
    ): Promise<Result> {
        const review = { kind: "document", receipt: "review" } as const;
        let receipt: "text" | "selected" | "confirmed";
        try {
            const result: unknown = await inspectPage(page, operation);
            check();
            if (operation.action === "fill" && result === true) {
                receipt = "text";
            } else if (operation.action === "upload" && (result === "confirmed" || result === "selected")) {
                receipt = result;
            } else {
                return review;
            }
        } catch {
            return review;
        }
        try {
            track();
        } catch {
            return { kind: "document", receipt, saveFailed: true };
        }
        return { kind: "document", receipt };
    }
    function attach(bytes: Uint8Array, track: () => void) {
        return deliver(
            {
                action: "upload",
                id: request.id,
                pdf: Buffer.from(bytes).toString("base64"),
                ...(request.action === "letter" && { letter: true as const }),
            },
            track,
        );
    }
    if (request.action === "letter") {
        const letterMode = () => store.readDetails().letter ?? (documents ? "attach" : "skip");
        const mode = letterMode();
        let editor: { document: string; step: string; field: Field } | undefined;
        const current = async (expected?: string) => {
            const scan = await inspect();
            const slots: Field[] = scan?.fields.filter(letterField) ?? [];
            const slot = slots.length === 1 ? slots[0] : undefined;
            check();
            const job = store.application(request.jobId);
            if (
                !slot ||
                letterMode() !== mode ||
                (record?.jobId && record.jobId !== request.jobId) ||
                !job ||
                job.report.selection.revision !== store.revision() ||
                (expected !== undefined && currentCoverLetter(job, store.preferences().answerContext) !== expected)
            ) {
                return;
            }
            // Some boards remount a blank editor while the model writes.
            // Rebind once, before dispatch, only on the same verified form.
            if (slot.id === request.id) {
                if (slot.kind === "textarea" && scan.editableDocument && !scan.frame && scan.step) {
                    editor = { document: scan.editableDocument, step: scan.step, field: slot };
                }
                return slot;
            }
            if (
                editor &&
                !scan.frame &&
                scan.editableDocument === editor.document &&
                scan.step === editor.step &&
                isDeepStrictEqual({ ...slot, id: request.id }, editor.field)
            ) {
                return slot;
            }
            return undefined;
        };
        const target = mode === "skip" ? undefined : await current(request.reviewed);
        if (!target) {
            throw new AssistantError(stale);
        }
        const draft = await preparation.answer(request.jobId, coverLetter.question, coverLetter.maxCharacters);
        check();
        if (draft.kind !== "answer" || draft.text.length > coverLetter.maxCharacters) {
            throw new AssistantError("Review the cover letter before attaching.");
        }
        if (mode === "preview" && request.reviewed === undefined) {
            return draft;
        }
        if (request.reviewed !== undefined && draft.text !== request.reviewed) {
            throw new AssistantError(stale);
        }
        if (target.kind === "textarea") {
            const field = await current(draft.text);
            if (field?.kind !== "textarea" || !fieldPolicy(field).canFill(draft.text)) {
                throw new AssistantError("Review the letter and the field length before filling.");
            }
            const capture =
                record?.jobId === request.jobId ? { record: record.id, question: coverLetter.question } : undefined;
            return deliver({ action: "fill", id: field.id, value: draft.text, capture }, () => {
                if (capture) {
                    store.tracker.answer(capture.record, {
                        question: coverLetter.question,
                        draft: draft.text,
                        answer: draft.text,
                    });
                }
            });
        }
        const details = store.readDetails();
        const pdf = await renderLetter(
            draft.text,
            details.fullName || [details.firstName, details.lastName].filter(Boolean).join(" "),
        );
        if ((await current(draft.text))?.kind !== "file") {
            throw new AssistantError(stale);
        }
        return attach(pdf, () => {
            if (record?.jobId === request.jobId) {
                store.tracker.answer(record.id, { question: coverLetter.question, draft: draft.text });
            }
        });
    }

    const prefs = store.preferences();
    if (record?.jobId && request.jobId !== record.jobId) {
        throw new AssistantError(stale);
    }
    if ((!prefs.upload && !documents) || (await inspect())?.resume !== request.id) {
        throw new AssistantError(stale);
    }
    check();
    const profile = snapshot();
    let selection = request.jobId ? store.application(request.jobId)?.report.selection : newVersion(profile, prefs);
    if (!selection || selection.revision !== profile.revision) {
        throw new AssistantError(stale);
    }
    if (request.profile) {
        if (!request.jobId || selection.entries.length || selection.skills.length) {
            throw new AssistantError(stale);
        }
        selection = newVersion(profile, prefs);
    }
    const data = compose(selection, profile, store.readDetails());
    const pdf = await renderResume(parent, data, selection.name, "preview");
    check();
    if ("error" in pdf) {
        throw new AssistantError(pdf.error);
    }
    if (!("bytes" in pdf) || (!store.preferences().upload && !documents) || (await inspect())?.resume !== request.id) {
        throw new AssistantError(stale);
    }
    check();
    return attach(pdf.bytes, () => {
        if (record) {
            store.tracker.attach(
                record.id,
                pdf.bytes,
                selection.design?.template ?? selection.name,
                JSON.stringify({ ...data, skills: [...data.skills] }),
            );
        }
    });
}
