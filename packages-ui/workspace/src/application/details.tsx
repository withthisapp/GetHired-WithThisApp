/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Details
 */

import type { Report } from "@get-hired/career-application";
import type { ContactInfo } from "@get-hired/ui-career/state";
import type { CareerAPI } from "@get-hired/career-profile";
import type { ApplicationContext } from "../applications.ts";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { useAssistant } from "./use-assistant.ts";
import { ApplicationForm } from "./form.tsx";
import { SudoButton } from "@sudoui-react/button/styled";
import { AssistantHeader, RequestStatus } from "./assistant-header.tsx";
import { ContactPanel } from "./contact-panel.tsx";
import { lazy, Suspense, useLayoutEffect, useRef, type RefObject } from "react";
import { TrackingCard } from "./tracking-card.tsx";
import { JobDescription } from "./job-description.tsx";
import "../assistant.css";

const Resume = lazy(() => import("./materials.tsx"));
export default function ApplicationDetails({
    form,
    status,
    actions,
    contactInfo,
    career,
    tailor,
    tab,
    positions,
    setTab,
    close,
}: {
    form: Omit<FormProps, "autofilling" | "openDetails" | "application"> & { application: ApplicationContext };
    status: ReturnType<typeof useAutofill>;
    actions: ReturnType<typeof useAssistant>;
    contactInfo: ContactInfo;
    career: CareerAPI;
    tailor(report: Report): void;
    tab: string;
    positions: RefObject<Map<string, number>>;
    setTab(name: string): void;
    close(): void;
}) {
    const scroll = useRef<HTMLDivElement>(null);
    const { application, draft, update, answers, details, busy, loading } = form;
    const { materials: job, posting, expired, tracking } = application;
    const { requestPending, autofilling, error, note, run, openApplication, saveContacts, clearMessages } = actions;
    const text = draft.text ?? job?.description ?? expired?.description ?? posting?.description ?? "";
    const anchor = JSON.stringify([job?.id ?? posting?.id, tab]);
    useLayoutEffect(() => {
        const node = scroll.current;
        const saved = positions.current;
        node?.scrollTo(0, saved.get(anchor) ?? 0);
        return () => {
            if (node) {
                saved.set(anchor, node.scrollTop);
            }
        };
    }, [anchor, positions]);
    function changeTab(name: string) {
        if (name === "Form") {
            update({ manual: true });
        }
        setTab(name);
        clearMessages();
    }
    return (
        <section className="ga" aria-label="Application assistant">
            <AssistantHeader
                application={application}
                tab={tab}
                busy={busy}
                run={run}
                close={close}
                changeTab={changeTab}
            />
            <RequestStatus application={application} error={error} note={note} requestPending={requestPending} />
            <div className="ga-scroll" ref={scroll}>
                {tab === "Form" && (
                    <ApplicationForm
                        {...form}
                        autofilling={autofilling}
                        openDetails={() => void changeTab("My details")}
                        status={status}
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
                        <div className="ga-activity" role="status">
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
                                    Fill fields only
                                </button>
                            </div>
                            <small>
                                OpenAI charges may apply. Sites may save answers and PDFs immediately. Document access
                                applies only to this job.
                            </small>
                        </div>
                    )}
                {tab === "Assistant" && <p>Open a job or application to begin.</p>}
                {tab === "Applied" && <p>Check the submission confirmation on the site.</p>}
                <div hidden={tab !== "Job & resume" || application.autoOpen}>
                    <Suspense fallback={<p role="status">Opening job materials…</p>}>
                        {job && tab === "Job & resume" && !application.autoOpen && (
                            <Resume
                                key={job.id}
                                draft={draft}
                                update={update}
                                job={job}
                                career={career}
                                details={details}
                                tailor={tailor}
                                run={run}
                                busy={busy || loading}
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
