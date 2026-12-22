/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Assistant Header
 */

import type { ApplicationContext } from "../applications.ts";
import type { useAssistant } from "./use-assistant.ts";
import { Sparkles, X } from "lucide-react";

export function AssistantHeader({
    application,
    tab,
    busy,
    run,
    close,
    changeTab,
}: {
    application: Pick<
        ApplicationContext,
        "materials" | "posting" | "expired" | "page" | "jobs" | "stopAutofill" | "detach"
    >;
    tab: string;
    busy: boolean;
    run: ReturnType<typeof useAssistant>["run"];
    close(): void;
    changeTab(name: string): void;
}) {
    const { materials: job, posting, expired } = application;
    const kind = application.page?.kind;
    const compact = tab === "Form" && (kind === "application" || kind === "step");
    const employer = job?.employer || posting?.employer;
    const title = compact && employer ? "Applying to " + employer : "Application";
    const role = job?.report.title || posting?.title || expired?.title;
    return (
        <>
            <div className="ga-row ga-header">
                <h2>
                    <Sparkles size={17} />
                    <span title={tab === "Form" ? title : tab}>{tab === "Form" ? title : tab}</span>
                </h2>
                <button
                    type="button"
                    aria-label="Close assistant"
                    onClick={close}
                >
                    <X size={18} />
                </button>
            </div>
            {compact && role && (
                <div className="ga-job">
                    <strong title={role}>{role}</strong>
                </div>
            )}
            {!compact && kind !== "submitted" && (job || posting || !!application.jobs.length) && (
                <div className="ga-job">
                    {posting && !job && !expired && (
                        <>
                            <strong>{posting.title}</strong>
                            <small>{[posting.employer, posting.host].filter(Boolean).join(" · ")}</small>
                        </>
                    )}
                    {(job || expired) && <small>Selected job · {job?.host ?? expired?.host}</small>}
                    {!!application.jobs.length && (
                        <select
                            aria-label="Application package"
                            disabled={busy}
                            value={job?.id ?? expired?.id ?? ""}
                            onChange={(e) => {
                                application.stopAutofill();
                                if (e.target.value) {
                                    void run({ action: "load", jobId: e.target.value });
                                } else {
                                    application.detach();
                                }
                            }}
                        >
                            <option value="">Choose prepared job</option>
                            {application.jobs.map((j) => (
                                <option
                                    key={j.id}
                                    value={j.id}
                                >
                                    {j.title || "Application"} · {j.employer || j.host}
                                    {j.stale ? " · Update" : ""}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
            )}
            {kind !== "submitted" && (
                <div className="ga-actions">
                    {tab !== "Form" && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeTab("Form")}
                        >
                            Review form
                        </button>
                    )}
                    {tab !== "Job & resume" && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeTab("Job & resume")}
                        >
                            Job &amp; resume
                        </button>
                    )}
                    {tab !== "My details" && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void changeTab("My details")}
                        >
                            My details
                        </button>
                    )}
                </div>
            )}
        </>
    );
}

export function RequestStatus({
    application,
    error,
    note,
    requestPending,
}: {
    application: Pick<ApplicationContext, "error" | "preparing" | "cancel">;
    error: string;
    note: string;
    requestPending: string;
}) {
    return (
        <>
            {error && (
                <p
                    className="ga-error"
                    role="alert"
                >
                    {error}
                </p>
            )}
            {note && (
                <p
                    className="ga-note"
                    role="status"
                >
                    {note}
                </p>
            )}
            {application.error && (
                <p
                    role="alert"
                    className="ga-error"
                >
                    {application.error}
                </p>
            )}
            {application.preparing ? (
                <p role="status">
                    Generating resume…
                    <button
                        type="button"
                        className="ga-link"
                        onClick={application.cancel}
                    >
                        Cancel
                    </button>
                </p>
            ) : (
                requestPending && <p role="status">{requestPending}</p>
            )}
        </>
    );
}
