/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Attachments
 */

import { isDeepStrictEqual } from "node:util";
import type { BrowserWindow, WebContents } from "electron";
import { confirmed } from "@get-hired/career-profile/evidence";
import { compose, newVersion } from "@get-hired/career-profile/resume";
import type { CareerProfile } from "@get-hired/career-profile";
import {
    versionKey,
    documentTarget,
    authorize,
    documentSlot,
    eligibleLetter,
    fieldPolicy,
    type Field,
} from "@get-hired/career-application";
import { redact, type Request, type Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";
import type { Operation } from "../controls/operation.ts";
import type { Preparation } from "../preparation.ts";
import { renderLetter, renderResume } from "../resume.ts";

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
        classify,
    }: {
        page: WebContents;
        parent: BrowserWindow;
        store: ReturnType<typeof openCareerStore>;
        preparation: Preparation;
        record: { jobId?: string | undefined; id: string } | undefined;
        check(): void;
        snapshot(): CareerProfile;
        classify(field: Field): boolean;
    },
): Promise<Result> {
    const inspect = () => inspectPage(page, { action: "scan" });
    const permitted = (live: string | undefined, enabled: boolean) =>
        authorize({
            action: "document",
            live,
            expected: request.id,
            boundJob: record?.jobId,
            job: request.jobId,
            enabled,
        });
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
                kind: request.action === "letter" ? "letter" : "resume",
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
            scan?.fields.forEach((field: Field) => classify(field));
            const slot = scan && documentSlot(scan.fields, "letter");
            check();
            const job = store.application(request.jobId);
            if (
                !slot ||
                !permitted(editor ? editor.field.id : slot.id, letterMode() === mode) ||
                !job ||
                job.report.selection.revision !== store.revision() ||
                (expected !== undefined &&
                    (job.letter?.id !== expected ||
                        !eligibleLetter(
                            job.letter,
                            documentTarget(slot),
                            redact(store.preferences().answerContext?.trim() ?? ""),
                        )))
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
        const draft = await preparation.letter(request.jobId, documentTarget(target));
        check();
        const live = await current(draft.id);
        if (!live) {
            throw new AssistantError(stale);
        }
        if (request.preview || (mode === "preview" && request.reviewed === undefined)) {
            return { kind: "drafted" };
        }
        if (request.reviewed !== undefined && draft.id !== request.reviewed) {
            throw new AssistantError(stale);
        }
        if (target.kind === "textarea") {
            const field = live;
            if (field.kind !== "textarea" || !fieldPolicy(field).canFill(draft.text)) {
                throw new AssistantError("Review the letter and the field length before filling.");
            }
            const capture =
                record?.jobId === request.jobId ? { record: record.id, question: "Cover Letter" } : undefined;
            return deliver({ action: "fill", id: field.id, value: draft.text, capture }, () => {
                if (capture) {
                    store.tracker.answer(capture.record, {
                        question: "Cover Letter",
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
        if ((await current(draft.id))?.kind !== "file" || !isDeepStrictEqual(details, store.readDetails())) {
            throw new AssistantError(stale);
        }
        return attach(pdf, () => {
            if (record?.jobId === request.jobId) {
                store.tracker.answer(record.id, { question: "Cover Letter", draft: draft.text });
            }
        });
    }

    async function liveResume() {
        const scan = await inspect();
        scan?.fields.forEach((field: Field) => classify(field));
        return scan && documentSlot(scan.fields, "resume")?.id;
    }
    const prefs = store.preferences();
    if (record?.jobId && request.jobId !== record.jobId) {
        throw new AssistantError(stale);
    }
    if (!permitted(await liveResume(), !!(prefs.upload || documents))) {
        throw new AssistantError(stale);
    }
    check();
    const profile = snapshot();
    let selection = request.jobId ? store.application(request.jobId)?.report.selection : newVersion(profile, prefs);
    if (!selection || selection.revision !== profile.revision) {
        throw new AssistantError(stale);
    }
    const binding = request.jobId ? versionKey(selection) : undefined;
    if (request.version !== binding) {
        throw new AssistantError(stale);
    }
    if (request.profile && request.jobId) {
        if (selection.highlights.length) {
            throw new AssistantError(stale);
        }
        selection = newVersion(profile, prefs);
    }
    if (
        !request.jobId &&
        !request.profile &&
        (selection.entries.length !== profile.experiences.length ||
            selection.highlights.length !== profile.facts.filter(confirmed).length ||
            selection.skills.length !== profile.tags.filter((t) => t.category).length)
    ) {
        throw new AssistantError(
            "The profile resume uses a limited selection. Review it in Resumes or explicitly attach the profile PDF.",
        );
    }
    if (!selection.highlights.length) {
        throw new AssistantError("Review your resume and select matching highlights before attaching.");
    }
    const details = store.readDetails();
    const data = compose(selection, profile, details);
    const pdf = await renderResume(parent, data, selection.name, "preview");
    check();
    if ("error" in pdf) {
        throw new AssistantError(pdf.error);
    }
    if (!("bytes" in pdf) || !permitted(await liveResume(), !!(store.preferences().upload || documents))) {
        throw new AssistantError(stale);
    }
    check();
    const current = request.jobId ? store.application(request.jobId) : undefined;
    if (
        (request.jobId && (!current || versionKey(current.report.selection) !== binding)) ||
        !isDeepStrictEqual(details, store.readDetails()) ||
        ((!request.jobId || request.profile) && !isDeepStrictEqual(prefs, store.preferences()))
    ) {
        throw new AssistantError(stale);
    }
    return attach(pdf.bytes, () => {
        if (record) {
            if (current && !request.profile) {
                store.tracker.saveReport(record.id, current.report);
            }
            store.tracker.attach(
                record.id,
                pdf.bytes,
                selection.design?.template ?? selection.name,
                JSON.stringify({ ...data, skills: [...data.skills] }),
            );
        }
    });
}
