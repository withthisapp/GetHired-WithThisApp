/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Assistant
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import { ApplicationForm } from "./application/form.tsx";
import { usePanelDraft, type DraftCache } from "./application/state.ts";
import type { AssistantPanelState } from "./applications.ts";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { CareerAPI } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { AssistantHeader, RequestStatus } from "./application/assistant-header.tsx";
import { ContactPanel } from "./application/contact-panel.tsx";
import { lazy, Suspense, useDeferredValue, useEffectEvent, useEffect, useRef, useState } from "react";
import { useAssistant } from "./application/use-assistant.ts";
import { TrackingCard } from "./application/tracking-card.tsx";
import { JobDescription } from "./application/job-description.tsx";
import "./assistant.css";

const Resume = lazy(() => import("./application/materials.tsx"));

export default function AssistantPanel({
    assistant,
    loading,
    close,
    contactInfo,
    tailor,
    application,
    career,
    cache,
    tabId,
    documentKey,
    answers,
}: {
    answers: SavedAnswers;
    cache: DraftCache;
    tabId: number;
    documentKey: string;
    application: AssistantPanelState;
    career: CareerAPI;
    tailor: (report: Report) => void;
    assistant: AssistantAPI;
    loading: boolean;
    close: () => void;
    contactInfo: ContactInfo;
}) {
    const scroll = useRef<HTMLDivElement>(null);
    const { materials: job, posting, expired, tracking } = application;
    const showMaterials = useDeferredValue(!!job, false);
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const { draft, update } = usePanelDraft(cache, tabId, documentKey, jobId);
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
    const [tab, setTab] = useState<string>(primary);
    const { details } = contactInfo;
    const text = draft.text ?? job?.description ?? expired?.description ?? posting?.description ?? "";

    const {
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
    } = useAssistant({ assistant, application, contactInfo, answers, draft, update });
    useEffect(() => {
        setTab(primary);
        scroll.current?.scrollTo(0, 0);
    }, [primary, kind]);
    const shouldOpen = application.autoOpen && tracking.ready && !busy && !loading && !error && tab === "Job & resume";
    const beginApplication = useEffectEvent(() => openApplication());
    useEffect(() => {
        if (!shouldOpen) {
            return;
        }
        const timer = setTimeout(() => void beginApplication().catch(reportError), 500);
        return () => void clearTimeout(timer);
    }, [shouldOpen, jobId]);
    function changeTab(name: string) {
        scroll.current?.scrollTo(0, 0);
        if (name !== "Form") {
            application.stopAutofill();
        }
        if (name === "Form") {
            update({ manual: true });
        }
        setTab(name);
        clearMessages();
    }
    return (
        <section
            className="ga"
            aria-label="Application assistant"
        >
            <AssistantHeader
                application={application}
                tab={tab}
                busy={busy}
                run={run}
                close={close}
                changeTab={changeTab}
            />
            <RequestStatus
                application={application}
                error={error}
                note={note}
                requestPending={requestPending}
            />
            <div
                className="ga-scroll"
                ref={scroll}
            >
                {tab === "Form" && (
                    <ApplicationForm
                        application={application}
                        autofilling={autofilling}
                        draft={draft}
                        update={update}
                        assistant={assistant}
                        setAutofilling={setAutofilling}
                        details={details}
                        saveDetails={contactInfo.save}
                        refreshDetails={contactInfo.load}
                        answers={answers}
                        busy={busy}
                        loading={loading}
                        run={run}
                        openDetails={() => void changeTab("My details")}
                    />
                )}
                {tab === "Job & resume" &&
                    (!application.entry || application.autoOpen) &&
                    !tracking.duplicate &&
                    !application.form &&
                    posting &&
                    !busy &&
                    !application.preparing &&
                    !application.error &&
                    !error && (
                        <div
                            className="ga-activity"
                            role="status"
                        >
                            <div>
                                <strong>
                                    {application.autoOpen ? "Opening application…" : "Open the form on the site"}
                                </strong>
                                {application.autoOpen && <small>Autofill and PDF uploads are on.</small>}
                            </div>
                        </div>
                    )}
                {!application.autoOpen && tab !== "My details" && (
                    <TrackingCard
                        tracking={tracking}
                        viewRecord={application.viewRecord}
                        stopAutofill={application.stopAutofill}
                        busy={busy}
                    />
                )}
                {application.entry &&
                    posting &&
                    !application.autoOpen &&
                    !application.form &&
                    !tracking.duplicate &&
                    tab === "Job & resume" && (
                        <div className="ga-card">
                            <div className="ga-start">
                                <SudoButton
                                    type="button"
                                    size="small"
                                    isDisabled={busy || loading || !tracking.ready}
                                    onClick={() => void openApplication(true).catch(reportError)}
                                >
                                    Fill and attach PDFs
                                </SudoButton>
                                <button
                                    type="button"
                                    className="ga-link"
                                    disabled={busy || loading || !tracking.ready}
                                    onClick={() => void openApplication().catch(reportError)}
                                >
                                    Start autofill
                                </button>
                            </div>
                            <small>Uses OpenAI. Sites may save answers and PDFs immediately.</small>
                        </div>
                    )}
                {tab === "Assistant" && <p>Open a job or application to begin.</p>}
                {tab === "Applied" && <p>Check the submission confirmation on the site.</p>}
                <div hidden={tab !== "Job & resume" || application.autoOpen}>
                    <Suspense fallback={<p role="status">Opening job materials…</p>}>
                        {job && showMaterials && (
                            <Resume
                                key={job.id}
                                job={job}
                                career={career}
                                details={details}
                                tailor={tailor}
                            />
                        )}
                    </Suspense>
                    <JobDescription
                        job={job}
                        expired={expired}
                        preparing={application.preparing}
                        text={text}
                        update={update}
                        run={run}
                        busy={busy}
                        loading={loading}
                    />
                </div>

                <ContactPanel
                    active={tab === "My details"}
                    answers={answers}
                    contactInfo={contactInfo}
                    saveContacts={saveContacts}
                    busy={busy}
                    onSaved={() => void changeTab("Form")}
                />
            </div>
        </section>
    );
}
