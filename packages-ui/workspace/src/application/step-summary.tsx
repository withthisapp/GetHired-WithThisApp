/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Step Summary
 */

import { Check } from "lucide-react";
import { emptyResume } from "./batch.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { FieldReview } from "./review.ts";
import type { AutofillStats } from "./session.ts";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 4 });

function LunaSummary({ luna, verified }: AutofillStats) {
    if (!luna) {
        return <p>0 Luna requests</p>;
    }
    return (
        <>
            <p>
                {luna.requests} Luna {luna.requests === 1 ? "request" : "requests"} ·{" "}
                {luna.cost === null ? "Cost unavailable" : `Estimated ${usd.format(luna.cost)}`}
                {luna.cost !== null && verified > 0 && ` · ${usd.format(luna.cost / verified)} per verified field`}
            </p>
            <p>
                {luna.input === null
                    ? "Token counts unavailable."
                    : `${luna.input.toLocaleString()} input tokens, including ${luna.cached?.toLocaleString()} cached reads and ${luna.written?.toLocaleString()} cache writes.`}
                {luna.measured > 0 &&
                    luna.measured < luna.requests &&
                    ` Counts cover ${luna.measured} of ${luna.requests} Luna requests.`}
            </p>
        </>
    );
}

type SummaryProps = Pick<FormProps, "busy" | "loading" | "autofilling" | "run"> & {
    status: Pick<
        ReturnType<typeof useAutofill>,
        | "scan"
        | "scanError"
        | "advancing"
        | "starting"
        | "stage"
        | "fresh"
        | "sources"
        | "progress"
        | "issue"
        | "log"
        | "jobId"
        | "start"
        | "report"
        | "warn"
    >;
    application: Pick<
        FormProps["application"],
        "materials" | "autofill" | "autofillStats" | "form" | "stopAutofill" | "tracking"
    >;
    review: Pick<FieldReview, "prepared">;
    skipLetter: boolean;
    profileReady: boolean;
    profileError: string;
};
export function StepSummary({
    status,
    application,
    review,
    busy,
    loading,
    autofilling,
    run,
    profileReady,
    skipLetter,
    profileError,
}: SummaryProps) {
    const { scan, fresh, sources, progress, issue, log, jobId, start, report, warn } = status;
    const { prepared } = review;
    const { materials: job, autofill: session, autofillStats: stats, form } = application;
    const empty = job && emptyResume(job);
    const fields = scan?.fields.filter((field) => !field.appendable || field.unverified) ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const complete = scan?.completed ?? 0;
    const compact = !!session?.documents && !!scan?.platform;
    const total = complete + fields.length;
    const required = fields.filter((f) => f.required).length;
    const available = !!fields.length || !!adding.length || !!scan?.resume || !!scan?.resumeAttached || !!complete;

    const resume = scan?.resume;
    const getResumeStatus = () => {
        if (scan?.resumeAttached) {
            return "Resume attached";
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
    const nextField = fields.find((field) => field.required) ?? fields.find((field) => field.unverified) ?? fields[0];
    const ready =
        scan?.final &&
        !scan.blocked &&
        !required &&
        !resume &&
        !fields.some((f) => f.unverified || (f.letter && !skipLetter));
    function activity() {
        if (profileError) {
            return ["Check My details", profileError];
        }
        if (status.scanError) {
            return ["Form unavailable", "Reopen to retry."];
        }
        if (autofilling) {
            return [status.stage, progress];
        }
        if (status.advancing) {
            return ["Step complete", "Continuing to the next step…"];
        }
        if (fresh && ready && !fields.length && !application.tracking.error && !application.tracking.duplicate) {
            return ["Ready for review", "Submit on the site."];
        }
        if (issue && !required) {
            return ["Check the site", issue];
        }
        if (application.tracking.error) {
            return ["Check application history", application.tracking.error];
        }
        if (loading || !scan || !profileReady || !application.tracking.ready || (!fresh && !session)) {
            return ["Checking application…"];
        }
        if (application.tracking.duplicate) {
            return ["Check the previous application"];
        }
        if (status.starting) {
            return ["Starting autofill…"];
        }
        if (!session && available && (fields.length || resume || adding.length)) {
            return jobId ? ["Ready to fill"] : ["Choose a job or fill from your profile"];
        }
        if (resume && (scan.resumeRequired || !required)) {
            return ["Waiting for you", "Check the resume upload on the site."];
        }
        if (compact && ready) {
            return ["Ready for review", "Submit on the site."];
        }
        if (scan.blocked && !required && !nextField?.unverified) {
            return ["Check the site", "Check missing or invalid answers and uploads."];
        }
        if (compact && required && prepared.filter((p) => p.field.required).every((p) => p.policy.manual)) {
            return ["Complete on site", required === 1 ? "1 required item" : required + " required items"];
        }
        if (compact && required) {
            return ["Information needed", required === 1 ? "1 required answer" : required + " required answers"];
        }
        if (nextField?.unverified) {
            return ["Check the site", nextField.label];
        }
        if (nextField) {
            const onSite = prepared.find((p) => p.field.id === nextField.id)?.policy.manual;
            return [
                required ? "Information needed" : "Optional fields left",
                (onSite ? "Check on site · " : "Review below · ") + nextField.label,
            ];
        }
        if (ready) {
            return ["Ready for review", "Submit on the site."];
        }
        return ["Continue on the site"];
    }
    const [title, detail] = activity();
    const batchCount =
        typeof progress === "number" ? progress + (progress === 1 ? " field filled" : " fields filled") : "";
    const done = (scan?.requiredComplete ?? 0) + Number(!!scan?.resumeRequired && !!scan.resumeAttached);
    const expected = done + required + Number(!!scan?.resumeRequired && !!resume);
    return (
        <>
            <div className="ga-activity">
                <div
                    role={profileError ? "alert" : "status"}
                    aria-atomic="true"
                >
                    <strong>{title}</strong>
                    {detail && <small>{detail}</small>}
                </div>
                {((session && !ready) || autofilling) && (
                    <button
                        type="button"
                        className="ga-link"
                        aria-label="Stop autofill"
                        onClick={() => {
                            application.stopAutofill();
                            warn("");
                            report("Autofill stopped. Check any fields already filled.");
                        }}
                    >
                        Stop
                    </button>
                )}
            </div>
            {!autofilling && (available || session || stats || progress || issue) && (
                <div className="ga-step">
                    {!session &&
                        !status.starting &&
                        (!!fields.length || !!adding.length || (!!resume && (settings?.upload || jobId))) && (
                            <>
                                <div className="ga-start">
                                    <SudoButton
                                        type="button"
                                        size="small"
                                        isDisabled={blocked}
                                        onClick={() => void start(fields, !!canAttach)}
                                    >
                                        {canAttach ? "Fill and attach PDFs" : getStartLabel()}
                                    </SudoButton>
                                    {canAttach && (
                                        <button
                                            type="button"
                                            className="ga-link"
                                            disabled={blocked}
                                            onClick={() => void start(fields, false)}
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
                    {fresh && (compact ? !!expected : !!total) && (
                        <div className="ga-meter">
                            <progress
                                aria-label="Fields complete"
                                max={compact ? expected : total}
                                value={compact ? done : complete}
                            />
                            <span>
                                {compact
                                    ? done + " / " + expected + " required"
                                    : batchCount || complete + " / " + total + " complete"}
                            </span>
                        </div>
                    )}
                    {issue && !!required && <small role="alert">{issue}</small>}
                    {scan?.frame && <small>{[scan.platform, scan.frame].filter(Boolean).join(" · ")}</small>}
                    <div
                        className="ga-files"
                        hidden={!fresh}
                    >
                        {(resume || scan?.resumeAttached) && (
                            <span>
                                {scan.resumeAttached && (
                                    <Check
                                        size={15}
                                        aria-hidden="true"
                                    />
                                )}
                                {getResumeStatus()}
                            </span>
                        )}
                        {(scan?.letterAttached ||
                            fields.some((field) => field.letter && (!skipLetter || field.required))) && (
                            <span>
                                {scan?.letterAttached && (
                                    <Check
                                        size={15}
                                        aria-hidden="true"
                                    />
                                )}
                                {scan?.letterAttached ? "Cover letter attached" : "Cover letter pending"}
                            </span>
                        )}
                    </div>
                    {resume && (settings?.upload || session?.documents) && !status.starting && (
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
                                    documents: session?.documents,
                                    profile: empty ? true : undefined,
                                });
                            }}
                        >
                            {job && !empty ? "Attach tailored resume PDF" : "Attach profile resume PDF"}
                        </button>
                    )}
                    {scan?.resume && !settings?.upload && !session?.documents && !canAttach && (
                        <small>Attach your resume on the site.</small>
                    )}
                    {!!progress && !ready && (!batchCount || !total) && <small>{batchCount || progress}</small>}
                    {(stats || !!sources.length || !!log.length) && (
                        <details>
                            <summary>Autofill details</summary>
                            {stats && (
                                <>
                                    <p>
                                        {(stats.milliseconds / 1000).toFixed(1)} s active · {stats.requests} AI{" "}
                                        {stats.requests === 1 ? "request" : "requests"}
                                    </p>
                                    <LunaSummary {...stats} />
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
                                    <summary>Profile matches ({sources.length})</summary>
                                    {sources.map((text, index) => (
                                        <p key={index}>{text}</p>
                                    ))}
                                </details>
                            )}
                            {!!log.length && (
                                <details>
                                    <summary>Luna decisions ({log.length})</summary>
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
