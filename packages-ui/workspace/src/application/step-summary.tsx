/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Step Summary
 */

import { versionKey } from "@get-hired/career-application";
import type { FileReceipt } from "@get-hired/agent-assistant";
import { Check } from "lucide-react";
import { emptyResume } from "./batch.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { AutofillStats } from "./session.ts";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 4 });

function UsageSummary({ usage, verified }: AutofillStats) {
    if (!usage) {
        return <p>0 Sol requests</p>;
    }
    return (
        <>
            <p>
                {usage.requests} Sol {usage.requests === 1 ? "request" : "requests"} ·{" "}
                {usage.cost === null ? "Cost unavailable" : `Estimated ${usd.format(usage.cost)}`}
                {usage.cost !== null && verified > 0 && ` · ${usd.format(usage.cost / verified)} per verified field`}
            </p>
            <p>
                {usage.input === null
                    ? "Token counts unavailable."
                    : `${usage.input.toLocaleString()} input tokens, including ${usage.cached?.toLocaleString()} cached reads and ${usage.written?.toLocaleString()} cache writes.`}
                {usage.measured > 0 &&
                    usage.measured < usage.requests &&
                    ` Counts cover ${usage.measured} of ${usage.requests} Sol requests.`}
            </p>
        </>
    );
}

type SummaryProps = Pick<FormProps, "busy" | "loading" | "autofilling" | "run"> & {
    status: ReturnType<typeof useAutofill>;
    application: Pick<FormProps["application"], "materials" | "autofill" | "autofillStats" | "form" | "tracking">;
    skipLetter: boolean;
    profileReady: boolean;
    profileError: string;
};
function receiptLabel(name: string, status: FileReceipt) {
    if (status === "review") {
        return "Check " + name.toLowerCase() + " on the site";
    }
    return name + (status === "confirmed" ? " confirmed" : " selected · Check upload");
}
export function StepSummary({
    status,
    application,
    busy,
    loading,
    autofilling,
    run,
    profileReady,
    skipLetter,
    profileError,
}: SummaryProps) {
    const { scan, fresh, sources, progress, issue, log, jobId, start, report, warn } = status;
    const { materials: job, autofill: session, autofillStats: stats, form } = application;
    const empty = job && emptyResume(job);
    const { fields, required, ready, title, detail, done, expected, working } = status.state;
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const complete = scan?.completed ?? 0;
    const compact = form && !!scan?.platform;
    const total = complete + fields.length;
    const available = !!fields.length || !!adding.length || !!scan?.resume || !!scan?.resumeStatus || !!complete;

    const resume = scan?.resume;
    const getResumeStatus = () => {
        if (scan?.resumeStatus) {
            return receiptLabel("Resume", scan.resumeStatus);
        }
        if (empty) {
            return "No matching resume content";
        }
        return scan?.resumeRequired ? "Resume required" : "Resume pending";
    };
    const getStartLabel = () => {
        if (application.tracking.duplicate) {
            return "Apply again";
        }
        if (form) {
            return "Start autofill";
        }
        return "Autofill this step";
    };
    const blocked = busy || loading || !fresh || !application.tracking.ready || !profileReady;
    const canAttach = form && jobId && !application.tracking.duplicate;
    const requiredMeter = compact && expected > 0;
    return (
        <>
            <div className="ga-activity">
                <div
                    role={profileError ? "alert" : "status"}
                    aria-atomic="true"
                >
                    <strong>{title}</strong>
                    {(profileError || detail) && <small>{profileError || detail}</small>}
                </div>
                {(session || autofilling) && (
                    <button
                        type="button"
                        className="ga-link"
                        aria-label="Stop autofill"
                        onClick={() => {
                            status.pause();
                            warn("");
                            report("Autofill stopped. Check any fields already filled.");
                        }}
                    >
                        Stop
                    </button>
                )}
            </div>
            {(available || session || stats || progress || issue) && (
                <div className="ga-step">
                    {!session &&
                        !status.starting &&
                        !autofilling &&
                        (!!fields.length || !!adding.length || (!!resume && (settings?.upload || jobId))) && (
                            <>
                                <div className="ga-start">
                                    <SudoButton
                                        type="button"
                                        size="small"
                                        isDisabled={blocked}
                                        onClick={() => void start(!!canAttach)}
                                    >
                                        {canAttach ? "Fill and attach PDFs" : getStartLabel()}
                                    </SudoButton>
                                    {canAttach && (
                                        <button
                                            type="button"
                                            className="ga-link"
                                            disabled={blocked}
                                            onClick={() => void start(false)}
                                        >
                                            {getStartLabel()}
                                        </button>
                                    )}
                                </div>
                                <small>
                                    Uses OpenAI. Sites may save {canAttach ? "answers and PDFs" : "answers"}{" "}
                                    immediately.
                                </small>
                            </>
                        )}
                    {(requiredMeter || !!total) && (
                        <div
                            className="ga-meter"
                            aria-busy={working}
                        >
                            <progress
                                aria-label={requiredMeter ? "Required fields complete" : "Fields complete"}
                                max={requiredMeter ? expected : total}
                                value={requiredMeter ? done : complete}
                            />
                            <span>
                                {requiredMeter
                                    ? done + " / " + expected + " required"
                                    : complete + " / " + total + " complete"}
                            </span>
                        </div>
                    )}
                    {issue && !!required && <small role="alert">{issue}</small>}
                    {status.local && <small>Local autofill only. Unlock your OpenAI key to use AI.</small>}
                    {session && status.retryable && !working && (
                        <button
                            type="button"
                            className="ga-link"
                            disabled={blocked}
                            onClick={status.retry}
                        >
                            Retry failed tasks
                        </button>
                    )}
                    {scan?.frame && <small>{[scan.platform, scan.frame].filter(Boolean).join(" · ")}</small>}
                    <div
                        className="ga-files"
                        aria-busy={working}
                    >
                        {(resume || scan?.resumeStatus) && (
                            <span>
                                {scan.resumeStatus === "confirmed" && (
                                    <Check
                                        size={15}
                                        aria-hidden="true"
                                    />
                                )}
                                {getResumeStatus()}
                            </span>
                        )}
                        {(scan?.letterStatus ||
                            fields.some((field) => field.purpose === "letter" && (!skipLetter || field.required))) && (
                            <span>
                                {scan?.letterStatus === "confirmed" && (
                                    <Check
                                        size={15}
                                        aria-hidden="true"
                                    />
                                )}
                                {scan?.letterStatus
                                    ? receiptLabel("Cover letter", scan.letterStatus)
                                    : "Cover letter pending"}
                            </span>
                        )}
                    </div>
                    {resume && (settings?.upload || status.documents) && !(session && working) && (
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy || loading || !fresh || (!!jobId && !job)}
                            onClick={() => {
                                warn("");
                                void run({
                                    action: "upload",
                                    id: resume,
                                    jobId: job?.id,
                                    documents: status.documents,
                                    profile: !job || empty ? true : undefined,
                                    version: job && versionKey(job.report.selection),
                                });
                            }}
                        >
                            {job && !empty ? "Attach tailored resume PDF" : "Attach profile resume PDF"}
                        </button>
                    )}
                    {scan?.resume && !settings?.upload && !status.documents && !canAttach && (
                        <small>Attach your resume on the site.</small>
                    )}
                    {!!progress && !working && !ready && <small>{progress}</small>}
                    {(stats || !!sources.length || !!log.length) && (
                        <details>
                            <summary>Autofill details</summary>
                            {stats && (
                                <>
                                    <p>
                                        {(stats.milliseconds / 1000).toFixed(1)} s active · {stats.requests} AI{" "}
                                        {stats.requests === 1 ? "request" : "requests"}
                                    </p>
                                    <UsageSummary {...stats} />
                                    {stats.attempts > 0 && (
                                        <p>
                                            {stats.verified} of {stats.attempts} field writes verified (
                                            {Math.round((100 * stats.verified) / stats.attempts)}%)
                                        </p>
                                    )}
                                    {stats.fields > 0 && (
                                        <p>
                                            {stats.fields - stats.verified} of {stats.fields} fields left for review (
                                            {Math.round((100 * (stats.fields - stats.verified)) / stats.fields)}%),
                                            including optional fields. Files excluded.
                                        </p>
                                    )}
                                </>
                            )}
                            {!!sources.length && (
                                <details>
                                    <summary>Autofill notes ({sources.length})</summary>
                                    {sources.map((text, index) => (
                                        <p key={index}>{text}</p>
                                    ))}
                                </details>
                            )}
                            {!!log.length && (
                                <details>
                                    <summary>Sol decisions ({log.length})</summary>
                                    {log.map((entry, index) => (
                                        <p key={index}>{entry}</p>
                                    ))}
                                </details>
                            )}
                        </details>
                    )}
                </div>
            )}
        </>
    );
}
