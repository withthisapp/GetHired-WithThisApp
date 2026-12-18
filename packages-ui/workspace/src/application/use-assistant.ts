/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Assistant
 */

import { useEffect, useRef, useCallback, useState } from "react";
import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { AssistantPanelState } from "../applications.ts";
import type { PanelDraft, UpdateDraft } from "./state.ts";

function progressNote(request: Request, count: number) {
    if (request.action === "upload") {
        return "Resume attached. Check the file on the site.";
    }
    let total;
    if (request.action === "letter") {
        total = 1;
    } else if (request.action === "batch") {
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
    application: Pick<AssistantPanelState, "accept" | "detach" | "materials" | "openApplication">;
    contactInfo: Pick<ContactInfo, "load" | "save">;
    answers: Pick<SavedAnswers, "refresh">;
    draft: Pick<PanelDraft, "matches">;
    update: UpdateDraft;
}) {
    const job = application.materials;
    const [requestPending, setRequestPending] = useState(false);
    const [autofilling, setAutofillState] = useState(false);
    const busy = requestPending || autofilling;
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
    async function openApplication() {
        setRequestPending(true);
        pendingAction.current = true;
        try {
            const result = await application.openApplication();
            if (result?.kind === "error") {
                setError(result.message);
            }
        } finally {
            pendingAction.current = false;
            setRequestPending(false);
        }
    }
    async function saveContacts(values: Parameters<ContactInfo["save"]>[0], onSaved: () => void) {
        setRequestPending(true);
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
            setRequestPending(false);
        }
    }

    async function afterFill(request: Extract<Request, { action: "fill" }>, saveFailed: boolean) {
        if (saveFailed) {
            setError("Field filled, but the answer could not be saved.");
            return;
        }
        const { remember, rule } = request;
        if (!remember && !rule) {
            setNote("Field filled. Check the value on the page.");
            return;
        }
        if (remember === "shared" || remember === "company" || remember === "job") {
            await answers.refresh();
        } else {
            await contactInfo.load();
        }
        setNote("Answer saved and field filled. Check the website.");
    }

    async function run(request: Request): Promise<Result> {
        pendingAction.current = true;
        setRequestPending(true);
        clearMessages();
        try {
            const result = await assistant.run(request);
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
                case "answer":
                    if (job) {
                        application.accept(await assistant.run({ action: "load", jobId: job.id }));
                    }
                    break;
                case "forgotten":
                    application.detach(true);
                    await answers.refresh();
                    break;
                case "progress":
                    setNote(progressNote(request, result.count));
                    break;
                case "filled":
                    if (request.action === "fill") {
                        await afterFill(request, !!result.saveFailed);
                    }
                    break;
                case "categories":
                case "context":
                case "fields":
                case "option":
                case "plan":
                    // These results are consumed directly by the requesting control.
                    break;
            }
            return result;
        } catch {
            const message = "Assistant unavailable. Try reopening the panel.";
            setError(message);
            return { kind: "error", message };
        } finally {
            pendingAction.current = false;
            setRequestPending(false);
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
