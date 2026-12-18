/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Step Summary
 */

import { emptyResume } from "./batch.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { FieldReview } from "./review.ts";

type SummaryProps = Pick<FormProps, "busy" | "loading" | "autofilling" | "run"> & {
    status: Pick<
        ReturnType<typeof useAutofill>,
        "scan" | "fresh" | "sources" | "progress" | "issue" | "log" | "jobId" | "cancel" | "start" | "report" | "warn"
    >;
    application: Pick<FormProps["application"], "materials" | "autofill" | "form" | "stopAutofill" | "tracking">;
    review: Pick<FieldReview, "prepared" | "values">;
    profileReady: boolean;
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
}: SummaryProps) {
    const { scan, fresh, sources, progress, issue, log, jobId, start, cancel, report, warn } = status;
    const { prepared, values } = review;
    const { materials: job, autofill: session, form } = application;
    const empty = job && emptyResume(job);
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const complete = scan?.completed ?? 0;
    const requiredDone = scan?.requiredComplete ?? 0;
    const required = fields.filter((f) => f.required).length;
    const manual = prepared.filter((p) => p.policy.manual).length;
    const available = !!fields.length || !!adding.length || !!scan?.resume || !!scan?.resumeAttached || !!complete;

    if (!available && !session && !progress && !issue) {
        return null;
    }
    const resume = scan?.resume;
    const getResumeStatus = () => {
        if (scan?.resumeAttached) {
            return "Resume attached";
        }
        if (empty) {
            return "No matching resume content";
        }
        if (job) {
            return "Resume prepared";
        }
        return "Resume not prepared";
    };
    const getResumeTitle = () => {
        if (empty) {
            return "Review profile resume";
        }
        if (job) {
            return "Resume ready";
        }
        if (jobId) {
            return "Prepare resume and fill";
        }
        return "Fill with your profile";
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
    return (
        <div className="ga-card ga-materials">
            {(scan?.platform || scan?.frame) && (
                <small>{[scan.platform, scan.frame].filter(Boolean).join(" · ")}</small>
            )}
            {!!(complete + fields.length) && (
                <>
                    <div className="ga-row">
                        <strong>This step</strong>
                        <span>
                            {complete} / {complete + fields.length} complete
                        </span>
                    </div>
                    {session && (
                        <small>
                            {session.filled} filled by autofill across steps · {values.length} ready now
                        </small>
                    )}
                    <progress
                        aria-label="Fields complete"
                        max={complete + fields.length}
                        value={complete}
                    />
                    <small>
                        {requiredDone} / {requiredDone + required} required complete · {required} required left ·{" "}
                        {fields.length - required} optional left
                    </small>
                    <small>
                        {manual} on site · {prepared.filter((p) => p.policy.review).length} to confirm ·{" "}
                        {fields.filter((f) => f.unverified).length} unverified
                    </small>
                </>
            )}
            {(job || scan?.resume || scan?.resumeAttached) && (
                <small>
                    {getResumeStatus()}
                    {scan?.resume && (scan.resumeRequired ? " · Attachment required" : " · Not attached")}
                    {job && " · Sol answers for job: " + job.answers.length}
                </small>
            )}
            {resume && settings?.upload && (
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
                            profile: empty ? true : undefined,
                        });
                    }}
                >
                    {job && !empty ? "Attach tailored resume PDF" : "Attach profile resume PDF"}
                </button>
            )}
            {scan?.resume && !settings?.upload && (
                <small>Attach your resume on the site or enable PDF upload in Resume preferences.</small>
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
            {progress && <p role="status">{progress}</p>}
            {issue && (
                <p
                    role="alert"
                    className="ga-error"
                >
                    {issue}
                </p>
            )}
            {session || autofilling ? (
                <>
                    {session && <small>Autofill is on. Review all answers and submit on the site yourself.</small>}
                    <button
                        type="button"
                        className="ga-link"
                        onClick={() => {
                            cancel();
                            application.stopAutofill();
                            report("Autofill stopped. Check any fields already filled.");
                        }}
                    >
                        Stop autofill
                    </button>
                </>
            ) : (
                (!!fields.length || !!adding.length || (!!resume && settings?.upload)) && (
                    <>
                        <strong>{getResumeTitle()}</strong>
                        <p>
                            {!jobId && "No job detected. Select a job for tailored answers. "}
                            {form
                                ? "Fill up to 100 fields across steps while this panel stays open."
                                : "Fill empty fields on this step."}{" "}
                            Review before submitting. Sites may save changes immediately. Applications keeps your
                            attached resume and supported answers locally.
                        </p>
                        <small>
                            Luna checks each new step and supported job conditions using labels, instructions and
                            posting context. Profile answers stay local until filled. Sol uses the job and confirmed
                            experience for resumes and answers. Only you can submit.
                        </small>
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={busy || loading || !fresh || !application.tracking.ready || !profileReady}
                            onClick={() => void start(fields)}
                        >
                            {getStartLabel()}
                        </SudoButton>
                    </>
                )
            )}
        </div>
    );
}
