/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Attachments
 */

import type { BrowserWindow, WebContents } from "electron";
import { compose, newVersion } from "@get-hired/career-profile/resume";
import type { CareerProfile } from "@get-hired/career-profile";
import type { Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";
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
    if (request.action === "letter") {
        const letterMode = () => store.readDetails().letter ?? (documents ? "attach" : "skip");
        const mode = letterMode();
        const current = async (expected?: string) => {
            const slots = (await inspect())?.fields.filter((f: Field) => f.letter);
            check();
            const job = store.application(request.jobId);
            return (
                slots?.length === 1 &&
                slots[0].id === request.id &&
                letterMode() === mode &&
                (!record?.jobId || record.jobId === request.jobId) &&
                job?.report.selection.revision === store.revision() &&
                (expected === undefined || currentCoverLetter(job, store.preferences().answerContext) === expected)
            );
        };
        if (mode === "skip" || !(await current(request.reviewed))) {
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
        const details = store.readDetails();
        const pdf = await renderLetter(
            draft.text,
            details.fullName || [details.firstName, details.lastName].filter(Boolean).join(" "),
        );
        if (!(await current(draft.text))) {
            throw new AssistantError(stale);
        }
        if (
            !(await inspectPage(page, {
                action: "upload",
                letter: true,
                id: request.id,
                pdf: Buffer.from(pdf).toString("base64"),
            }))
        ) {
            throw new AssistantError("Could not verify the cover letter. Check the attachment on the site.");
        }
        if (record?.jobId === request.jobId) {
            store.tracker.answer(record.id, { question: coverLetter.question, draft: draft.text });
        }
        return { kind: "progress", count: 1 };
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
    if (
        !("bytes" in pdf) ||
        (!store.preferences().upload && !documents) ||
        !(await inspectPage(page, {
            action: "upload",
            id: request.id,
            pdf: Buffer.from(pdf.bytes).toString("base64"),
        }))
    ) {
        throw new AssistantError("Could not verify the resume. Check the attachment on the site.");
    }
    if (record) {
        store.tracker.attach(
            record.id,
            pdf.bytes,
            selection.design?.template ?? selection.name,
            JSON.stringify({ ...data, skills: [...data.skills] }),
        );
    }
    return { kind: "progress", count: 1 };
}
