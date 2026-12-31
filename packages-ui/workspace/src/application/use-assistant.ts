/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Assistant
 */

import { useEffect, useRef, useCallback, useState } from "react";
import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { ApplicationContext } from "../applications.ts";
import type { ApplicationDraft, UpdateDraft } from "./state.ts";

const actions: Partial<Record<Request["action"], string>> = {
    analyze: "Analyzing the job and generating your resume…",
    refresh: "Updating your resume…",
    reveal: "Finding the field…",
    match: "Checking your profile and saved answers…",
    draft: "Drafting an answer from confirmed experience…",
    upload: "Attaching your resume…",
    exportLetter: "Saving your cover letter…",
    composeLetter: "Writing your cover letter…",
    letter: "Preparing your cover letter…",
    job: "Finding the job description…",
    fill: "Filling your answer…",
    batch: "Filling empty fields…",
    load: "Loading job materials…",
};

function progressNote(request: Request, count: number) {
    let total;
    if (request.action === "batch") {
        total = request.values.length;
    } else if (request.action === "add") {
        total = request.count;
    } else {
        total = 0;
    }
    return (
        count +
        " / " +
        total +
        (request.action === "add" ? " rows added." : " fields filled.") +
        (total === count ? " Check the page before continuing." : " Form changed. Review remaining fields.")
    );
}

export function useAssistant({
    assistant,
    application,
    contactInfo,
    answers,
    draft,
    update,
}: {
    assistant: Pick<AssistantAPI, "run" | "cancel">;
    application: Pick<ApplicationContext, "accept" | "detach" | "materials" | "openApplication">;
    contactInfo: Pick<ContactInfo, "load" | "save">;
    answers: Pick<SavedAnswers, "refresh">;
    draft: Pick<ApplicationDraft, "matches">;
    update: UpdateDraft;
}) {
    const job = application.materials;
    const [requestPending, setRequestPending] = useState("");
    const [autofilling, setAutofillState] = useState(false);
    const busy = !!requestPending || autofilling;
    const [error, setError] = useState("");
    const [note, setNote] = useState("");
    const setAutofilling = useCallback((active: boolean) => {
        setAutofillState(active);
        if (active) {
            setError("");
            setNote("");
        }
    }, []);

    const pendingAction = useRef(false);
    useEffect(
        () => () => {
            if (pendingAction.current) {
                assistant.cancel();
            }
        },
        [assistant],
    );

    function clearMessages() {
        setNote("");
        setError("");
    }
    async function openApplication(documents = false, automatic = false) {
        clearMessages();
        setRequestPending("Opening application…");
        pendingAction.current = true;
        try {
            const result = await application.openApplication(documents, automatic);
            if (result?.kind === "error") {
                setError(result.message);
            }
        } finally {
            pendingAction.current = false;
            setRequestPending("");
        }
    }
    async function saveContacts(values: Parameters<ContactInfo["save"]>[0], onSaved: () => void) {
        setRequestPending("Saving your details…");
        setError("");
        try {
            if (!(await contactInfo.save(values))) {
                throw new Error();
            }
            onSaved();
            setNote("Contact details saved on this device.");
        } catch {
            setError("Could not save contact details. Try again.");
        } finally {
            setRequestPending("");
        }
    }

    async function afterFill(request: Extract<Request, { action: "fill" }>, saveFailed: boolean, signal?: AbortSignal) {
        if (saveFailed) {
            setError("Field filled, but the answer could not be saved.");
            return;
        }
        const { remember, rule } = request;
        if (!remember && !rule) {
            return;
        }
        if (remember === "shared" || remember === "company" || remember === "job") {
            await answers.refresh();
        } else {
            await contactInfo.load();
        }
        if (!signal?.aborted) {
            setNote("Answer saved and field filled. Check the website.");
        }
    }

    async function run(request: Request, signal?: AbortSignal): Promise<Result> {
        // The session owns busy state and cancellation for its own writes.
        if (!signal) {
            pendingAction.current = true;
            setRequestPending(actions[request.action] ?? "Updating the application…");
        }
        clearMessages();
        try {
            const result = await assistant.run(request);
            if (signal?.aborted) {
                return result;
            }
            switch (result.kind) {
                case "error":
                    setError(result.message);
                    break;
                case "matches":
                    update({ matches: { ...draft.matches, ...result.matches } });
                    break;
                case "job":
                    update({ text: result.text });
                    break;
                case "report":
                case "expired":
                    application.accept(result);
                    break;
                case "exported":
                    if (result.saved) {
                        setNote("Cover letter saved.");
                    }
                    break;
                case "drafted":
                case "answer":
                    if (job) {
                        application.accept(await assistant.run({ action: "load", jobId: job.id }));
                    }
                    break;
                case "forgotten":
                    application.detach(true);
                    await answers.refresh();
                    break;
                case "document":
                    if (result.saveFailed) {
                        setError("The document was added to the form. Could not save it to application history.");
                    }
                    if (result.receipt === "review") {
                        setError("Check the document on the site before retrying.");
                    } else if (result.receipt === "text") {
                        setNote("Cover letter filled.");
                    } else {
                        setNote(
                            result.receipt === "confirmed"
                                ? "The site confirmed the PDF."
                                : "PDF selected. Check the upload on the site.",
                        );
                    }
                    break;
                case "batch":
                    setNote(progressNote(request, result.verified.length));
                    break;
                case "progress":
                    setNote(progressNote(request, result.count));
                    break;
                case "filled":
                    if (request.action === "fill") {
                        await afterFill(request, !!result.saveFailed, signal);
                    }
                    break;
                case "revealed":
                    setNote(result.focused ? "Field focused on the site." : "Field highlighted on the site.");
                    break;
                case "solved":
                case "choices":
                case "categories":
                case "context":
                case "fields":
                case "option":
                case "plan":
                case "identified":
                case "rescan":
                    // These results are consumed directly by the requesting control.
                    break;
            }
            return result;
        } catch {
            const message = "Assistant unavailable. Try again on the current page.";
            if (!signal?.aborted) {
                setError(message);
            }
            return { kind: "error", message };
        } finally {
            if (!signal) {
                pendingAction.current = false;
                setRequestPending("");
            }
        }
    }

    return {
        busy,
        requestPending,
        autofilling,
        setAutofilling,
        error,
        note,
        run,
        openApplication,
        saveContacts,
        clearMessages,
    };
}
