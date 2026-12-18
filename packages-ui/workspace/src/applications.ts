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
import { useEffect, useState } from "react";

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
            return "Review & fill";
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
    const { context, selected, accept, clearSelection, paused, opening } = useJobContext(
        assistant,
        page,
        browser,
        tabs,
    );
    const tab = page?.journey;
    function detach(forget = false) {
        setAutofill(undefined);
        clearSelection(forget);
    }
    const [autofill, setAutofill] = useState<{
        tab: number;
        origin: string;
        frame?: string | undefined;
        jobId: string;
        seen: Set<string>;
        remaining: number;
        filled: number;
    }>();
    const id = context.materials?.id ?? context.expired?.id ?? context.posting?.id;
    const item = id ? tasks.items.find((t) => t.jobId === id) : undefined;
    const preparing = item?.status === "queued" || item?.status === "running";
    const error = !context.materials && item?.status === "failed" ? item.message : context.error;
    const kind = context.page?.kind;
    const origin = page?.url.startsWith("https:") ? new URL(page.url).origin : "";
    const form = kind === "application" || kind === "step";
    const tracking = useTracking(assistant, page, kind, context.expired ?? context.posting, context.materials, tabs);
    const intent = opening.current;
    const fromPosting =
        intent &&
        intent.tab === tab &&
        intent.origin === origin &&
        id === intent.jobId &&
        page &&
        ["/apply", "/application", "/apply/applyManually"].some(
            (suffix) => new URL(page.url).pathname === intent.path + suffix,
        );
    const login = kind === "sign-in" || kind === "register" || kind === "verify";
    const same = autofill && tab === autofill.tab && origin === autofill.origin;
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
        if (autofill && (!same || (kind && !form) || (id && id !== autofill.jobId))) {
            setAutofill(undefined);
        }
    }, [autofill, same, kind, form, id, origin, tab, intent, login, opening]);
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
        fromPosting,
        async openApplication() {
            if (!context.posting || !context.entry || !page || tab === undefined || !origin || tracking.duplicate) {
                return;
            }
            const target = {
                tab,
                origin,
                jobId: context.posting.id,
                path: new URL(page.url).pathname.replace(/\/$/, ""),
            };
            opening.current = target;
            paused.current.delete(tab);
            const result = await assistant.run({ action: "open", jobId: target.jobId });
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
        autofill: same && form && (id ?? "") === autofill.jobId ? autofill : undefined,
        startAutofill(jobId: string, visited: Set<string>, remaining: number, filled: number, frame?: string) {
            opening.current = undefined;
            if (form && tab !== undefined && origin) {
                paused.current.delete(tab);
                setAutofill({ tab, origin, jobId, seen: visited, remaining, filled, frame });
            }
        },
        stopAutofill() {
            opening.current = undefined;
            if (form && tab !== undefined) {
                paused.current.add(tab);
            }
            setAutofill(undefined);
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
    | "fromPosting"
    | "autofill"
    | "startAutofill"
    | "stopAutofill"
    | "accept"
> & { tracking: Pick<ApplicationState["tracking"], "ready" | "duplicate" | "begin"> };
export type AssistantPanelState = Omit<ApplicationState, "label" | "login">;
