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
import { lazy, useLayoutEffect, useRef, useState } from "react";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { useApplications } from "../applications.ts";
import type { DraftCache } from "./state.ts";

const ApplicationController = lazy(() => import("../assistant.tsx"));
const LoginPanel = lazy(() => import("../accounts.tsx").then((module) => ({ default: module.LoginPanel })));
type Application = ReturnType<typeof useApplications>;

// Details are a local workspace screen. Entering or leaving it must not
// start a run, cancel a run, or resize the browser's content rectangle.
export function useApplicationView(page: PageState | undefined, application: Application, browser: BrowserAPI) {
    const toggle = useRef<HTMLButtonElement>(null);
    const view = application.page;
    const documentKey = JSON.stringify([page?.pageId, page?.url, view?.document]);
    const [screen, setScreen] = useState<{ key: string; login: boolean }>();
    const login = application.login;
    const details = !!page && screen?.key === documentKey && screen.login === login;
    const id = page?.pageId;
    const [indicator, setIndicator] = useState<string>();
    useLayoutEffect(() => {
        setIndicator(undefined);
        if (id === undefined || !application.form || details) {
            return;
        }
        return browser.onApplicationAction((target, command) => {
            if (id === target && (command === "indicator-ready" || command === "indicator-unavailable")) {
                setIndicator(command === "indicator-ready" ? documentKey : undefined);
            }
        });
    }, [application.form, browser, id, details, documentKey]);
    useLayoutEffect(() => {
        if (id === undefined) {
            setScreen(undefined);
            return;
        }
        if (details) {
            browser.present(id, "details");
        }
        return () => void browser.present(id, null);
    }, [browser, id, details, documentKey]);
    function showDetails(open: boolean) {
        setScreen(open ? { key: documentKey, login } : undefined);
        if (!open) {
            toggle.current?.focus();
        }
    }
    return {
        toggle,
        details,
        showDetails,
        documentKey,
        fallback: application.form && !details && indicator !== documentKey,
    };
}

export function ApplicationView({
    details,
    showDetails,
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
}: {
    details: boolean;
    showDetails(open: boolean): void;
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
                close={() => void showDetails(false)}
            />
        );
    }
    if (!view) {
        return (
            <p className="gh-loading" role="status">
                {page.error || application.error || "Checking page…"}
            </p>
        );
    }
    return (
        <ApplicationController
            visible={details}
            showDetails={showDetails}
            browser={browser}
            pageId={page.pageId}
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
        />
    );
}
