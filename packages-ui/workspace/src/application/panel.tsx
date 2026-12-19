/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Panel
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import type { BrowserAPI, PageState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { lazy, startTransition, useEffect, useRef } from "react";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { useApplications } from "../applications.ts";
import type { useBrowserSession } from "../browser-session.ts";
import type { DraftCache } from "./state.ts";

const loadAssistant = () => import("../assistant.tsx");
const loadAccounts = () => import("../accounts.tsx");
const AssistantPanel = lazy(loadAssistant);
const LoginPanel = lazy(() => loadAccounts().then((module) => ({ default: module.LoginPanel })));

type Application = ReturnType<typeof useApplications>;
export function usePanel(
    page: PageState | undefined,
    application: Application,
    { panels, setPanels }: Pick<ReturnType<typeof useBrowserSession>, "panels" | "setPanels">,
) {
    const toggle = useRef<HTMLButtonElement>(null);
    // Preload the active page's UI even when its panel has been dismissed.
    const kind = application.page?.kind;
    const posting = !!application.posting;
    const { login } = application;
    useEffect(() => {
        if (login) {
            void loadAccounts().catch(() => {});
        } else if (posting || kind === "application" || kind === "step") {
            void loadAssistant().catch(() => {});
            if (posting) {
                void import("./materials.tsx").catch(() => {});
            }
        }
    }, [kind, login, posting]);
    const view = application.page;
    const documentKey = JSON.stringify([page?.pageId, page?.url, view?.document]);
    // A dialog can replace the posting without a navigation. Ignore observer
    // versions so routine DOM updates cannot reopen a dismissed panel.
    let target;
    if (application.form) {
        target = "form";
    } else if (
        login &&
        page &&
        /\.myworkday(?:jobs|site)\.com$/.test(new URL(page.url).hostname) &&
        /\/job\/.+\/apply(?:\/applyManually)?\/?$/.test(new URL(page.url).pathname)
    ) {
        target = kind;
    } else if (kind === "ordinary") {
        target = application.posting?.id;
    } else {
        target = undefined;
    }
    const context = documentKey + ":" + target;
    const choice = page && panels.get(page.activeId);
    const assisting = choice === "open" || (!!target && choice?.dismissed !== context);
    function setAssisting(open: boolean) {
        if (!page) {
            return;
        }
        const id = page.activeId;
        if (open) {
            startTransition(() => void setPanels((previous) => new Map(previous).set(id, "open")));
        } else {
            application.stopAutofill();
            setPanels((previous) => new Map(previous).set(id, { dismissed: context }));
            toggle.current?.focus();
        }
    }

    return { toggle, assisting, setAssisting, documentKey };
}

export function PagePanel({
    page,
    application,
    documentKey,
    browser,
    contactInfo,
    drafts,
    answers,
    career,
    assistant,
    tailor,
    close,
}: {
    page: PageState;
    application: Application;
    documentKey: string;
    browser: BrowserAPI;
    contactInfo: ContactInfo;
    drafts: DraftCache;
    answers: SavedAnswers;
    career: CareerAPI;
    assistant: AssistantAPI;
    tailor(report: Report): void;
    close(): void;
}) {
    const { login, page: view } = application;
    if (login && view) {
        return (
            <LoginPanel
                key={[view.document, view.kind, view.method, view.scope].join(":")}
                browser={browser}
                page={view}
                pageId={page.pageId}
                title={application.materials?.report.title ?? application.posting?.title}
                preparing={application.preparing}
                email={contactInfo.details?.email}
                close={close}
            />
        );
    }
    if (!view) {
        return (
            <p
                className="gh-loading"
                role="status"
            >
                {page.error || application.error || "Checking page…"}
            </p>
        );
    }
    return (
        <AssistantPanel
            key={documentKey}
            documentKey={documentKey}
            cache={drafts}
            tabId={page.activeId}
            application={application}
            answers={answers}
            career={career}
            assistant={assistant}
            contactInfo={contactInfo}

            tailor={tailor}
            loading={page.loading}
            close={close}
        />
    );
}
