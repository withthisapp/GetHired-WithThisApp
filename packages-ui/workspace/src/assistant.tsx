/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Assistant
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import type { BrowserAPI } from "@get-hired/browser-core";
import { useApplicationIndicator } from "./application/use-application-indicator.ts";
import { useAutofill } from "./application/use-autofill.ts";
import { useApplicationDraft, type DraftCache } from "./application/state.ts";
import type { ApplicationContext } from "./applications.ts";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { CareerAPI } from "@get-hired/career-profile";
import { lazy, Suspense, useEffectEvent, useEffect, useRef, useState } from "react";
import { useAssistant } from "./application/use-assistant.ts";

const ApplicationDetails = lazy(() => import("./application/details.tsx"));

export default function ApplicationController({
    visible,
    showDetails,
    browser,
    pageId,
    assistant,
    loading,
    contactInfo,
    tailor,
    application,
    career,
    cache,
    tabId,
    documentKey,
    answers,
}: {
    visible: boolean;
    showDetails(visible: boolean): void;
    browser: BrowserAPI;
    pageId: number;
    answers: SavedAnswers;
    cache: DraftCache;
    tabId: number;
    documentKey: string;
    application: ApplicationContext;
    career: CareerAPI;
    tailor: (report: Report) => void;
    assistant: AssistantAPI;
    loading: boolean;
    contactInfo: ContactInfo;
}) {
    const { materials: job, posting, expired, tracking } = application;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const { draft, update } = useApplicationDraft(cache, tabId, documentKey, jobId);
    const kind = application.page?.kind;
    let primary;
    if (kind === "submitted") {
        primary = "Applied";
    } else if (kind === "application" || kind === "step") {
        primary = "Form";
    } else if (posting || expired) {
        primary = "Job & resume";
    } else if (draft.manual) {
        primary = "Form";
    } else {
        primary = "Assistant";
    }
    const positions = useRef(new Map<string, number>());
    const [tab, setTab] = useState(primary);
    const actions = useAssistant({ assistant, application, contactInfo, answers, draft, update });
    const { busy, error, run, setAutofilling, openApplication } = actions;
    useEffect(() => {
        setTab(primary);
    }, [primary]);
    const shouldOpen = application.autoOpen && tracking.ready && !busy && !loading && !error && tab === "Job & resume";
    const beginApplication = useEffectEvent(() => openApplication(false, true));
    useEffect(() => {
        if (!shouldOpen) {
            return;
        }
        const timer = setTimeout(() => void beginApplication().catch(reportError), 500);
        return () => void clearTimeout(timer);
    }, [shouldOpen, jobId]);
    const form = {
        application,
        draft,
        update,
        details: contactInfo.details,
        answers,
        busy,
        loading: loading || (!application.form && !(visible && tab === "Form")),
        async run(...args: Parameters<typeof run>) {
            const result = await run(...args);
            if (result.kind === "revealed") {
                showDetails(false);
            }
            return result;
        },
    };
    const status = useAutofill({
        ...form,
        assistant,
        error,
        setAutofilling,
        saveDetails: contactInfo.save,
        refreshDetails: contactInfo.load,
    });
    useApplicationIndicator({ browser, assistant, form, pageId, application, status, visible, showDetails });
    if (!visible) {
        return null;
    }
    return (
        <Suspense fallback={<p role="status">Opening application details…</p>}>
            <ApplicationDetails
                form={form}
                status={status}
                actions={actions}
                contactInfo={contactInfo}
                career={career}
                tailor={tailor}
                positions={positions}
                tab={tab}
                setTab={setTab}
                close={() => void showDetails(false)}
            />
        </Suspense>
    );
}
