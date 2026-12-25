/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Applications
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import { useJobContext } from "./application/job-context.ts";

import type { BrowserAPI, PageContext, PageState, TabInfo, TaskState } from "@get-hired/browser-core";
import { useTracking } from "./tracking.ts";
import { useEffect } from "react";
import { useApplicationSession } from "./application/session.ts";

function toolbarLabel(
    kind: PageContext["kind"] | undefined,
    preparing: boolean,
    ready: boolean,
    failed: boolean,
    posting: boolean,
) {
    switch (kind) {
        case "sign-in":
            return "Sign in";
        case "register":
            return "Create account";
        case "verify":
            return "Verification needed";
        case "submitted":
            return "Applied";
        case "application":
        case "step":
            return undefined;
        case undefined:
        case "ordinary":
            break;
    }
    if (preparing) {
        return "Preparing…";
    }
    if (ready) {
        return "Resume ready";
    }
    if (failed) {
        return "Review job";
    }
    return posting ? "Prepare resume" : "Assistant";
}
export function useApplications(
    assistant: AssistantAPI,
    page: PageState | undefined,
    tasks: TaskState,
    browser: Pick<BrowserAPI, "observe" | "task" | "show">,
    tabs?: TabInfo[],
) {
    const { context, selected, accept, clearSelection, paused, opening, opened } = useJobContext(
        assistant,
        page,
        browser,
        tabs,
    );
    const tab = page?.journey;
    const id = context.materials?.id ?? context.expired?.id ?? context.posting?.id;
    const kind = context.page?.kind;
    const session = useApplicationSession(assistant, page, kind, id, tabs);
    const { form, autofill } = session;
    function detach(forget = false) {
        session.stop();
        clearSelection(forget);
    }
    const item = id ? tasks.items.find((t) => t.jobId === id) : undefined;
    const preparing = item?.status === "queued" || item?.status === "running";
    const error = !context.materials && item?.status === "failed" ? item.message : context.error;
    const origin = session.scope?.origin;
    const tracking = useTracking(assistant, page, kind, context.expired ?? context.posting, context.materials, session);
    const intent = opening.current;
    const openingJob = intent && intent.tab === tab && intent.origin === origin && id === intent.jobId;
    const path = openingJob && page ? new URL(page.url).pathname : undefined;
    const fromPosting =
        intent &&
        path !== undefined &&
        ["/apply", "/application", "/apply/applyManually"].some((suffix) => path === intent.path + suffix);
    const login = kind === "sign-in" || kind === "register" || kind === "verify";
    useEffect(() => {
        if (
            intent &&
            (tab !== intent.tab ||
                origin !== intent.origin ||
                login ||
                kind === "submitted" ||
                (id && intent.jobId !== id))
        ) {
            opening.current = undefined;
        }
    }, [kind, id, origin, tab, intent, login, opening]);
    const manual = fromPosting && !intent.automatic;
    const automaticJob = !!id && context.automaticJobId === id && tab !== undefined && !paused.current.has(tab);
    const label = toolbarLabel(kind, preparing, !!context.materials && !!context.posting, !!error, !!context.posting);
    return {
        ...context,
        tracking,
        viewRecord(recordId: string) {
            tracking.select(recordId);
            browser.show("Applications");
        },
        login,
        label,
        preparing,
        error,
        accept,
        detach,
        form,
        fromPosting: manual,
        // The launch guard flips immediately. Keep the controller that owns the pending request mounted.
        openingPosting: kind === "ordinary" && path !== undefined && path.replace(/\/$/, "") === intent?.path,
        autoOpen:
            automaticJob &&
            !!context.entry &&
            kind === "ordinary" &&
            !tracking.duplicate &&
            !error &&
            opened.current.get(tab) !== id,
        paused: tab !== undefined && paused.current.has(tab),
        autoFillJob: !manual && !!id && context.automaticJobId === id && form,
        documents: !!(manual && intent.documents),
        async openApplication(documents = false, automatic = false) {
            if (!context.posting || !context.entry || !page || tab === undefined || !origin || tracking.duplicate) {
                return;
            }
            const target = {
                tab,
                origin,
                jobId: context.posting.id,
                documents,
                automatic,
                path: new URL(page.url).pathname.replace(/\/$/, ""),
            };
            opened.current.set(tab, target.jobId);
            opening.current = target;
            paused.current.delete(tab);
            const result = await assistant.run(
                { action: "open", jobId: target.jobId },
                automatic ? target.jobId : undefined,
            );
            if (result.kind !== "progress" && opening.current === target) {
                opening.current = undefined;
            }
            return result;
        },
        canStart:
            tracking.ready &&
            !tracking.duplicate &&
            form &&
            tab !== undefined &&
            !paused.current.has(tab) &&
            !autofill &&
            !error &&
            (!selected.current.id || id === selected.current.id),
        autofill,
        formRun: session.run,
        autofillStats: session.stats,
        checkpoint: session.checkpoint,
        recordAdvance: session.recordAdvance,
        startAutofill(...args: Parameters<typeof session.resume>) {
            opening.current = undefined;
            if (form && tab !== undefined && origin) {
                paused.current.delete(tab);
                session.resume(...args);
            }
        },
        stopAutofill(...args: Parameters<typeof session.stop>) {
            opening.current = undefined;
            if (tab !== undefined && (form || automaticJob)) {
                if (id) {
                    opened.current.set(tab, id);
                }
                paused.current.add(tab);
            }
            session.stop(...args);
        },
        cancel: () => {
            if (item) {
                browser.task({ action: "cancel", id: item.id });
            }
        },
    };
}

type ApplicationState = ReturnType<typeof useApplications>;
export type FormSession = Pick<
    ApplicationState,
    | "page"
    | "materials"
    | "expired"
    | "posting"
    | "form"
    | "canStart"
    | "autoFillJob"
    | "fromPosting"
    | "documents"
    | "autofill"
    | "autofillStats"
    | "checkpoint"
    | "paused"
    | "error"
    | "recordAdvance"
    | "formRun"
    | "startAutofill"
    | "stopAutofill"
    | "accept"
> & { tracking: Pick<ApplicationState["tracking"], "ready" | "duplicate" | "begin" | "error"> };
export type ApplicationContext = Omit<ApplicationState, "label" | "login">;
