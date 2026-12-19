/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Form
 */

import { useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";
import { missingRows } from "./batch.ts";
import { reviewFields, filterReview } from "./review.ts";
import { ReviewList } from "./review-list.tsx";
import { StepSummary } from "./step-summary.tsx";
import { WorkAuthorization } from "./work-authorization.tsx";
import type { FormProps } from "./state.ts";
import { useAutofill } from "./use-autofill.ts";

export function ApplicationForm(props: FormProps) {
    const {
        application,
        draft,
        update,
        answers,
        details,
        saveDetails,
        busy,
        loading,
        run,
        openDetails,
        autofilling,
        setAutofilling,
    } = props;

    const status = useAutofill(props);
    const { scan, scanError, fresh, applyEdits, report, warn } = status;
    const { edits } = draft;
    const { materials: job, autofill: session } = application;
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [filter, filterBy] = useState("all");

    const review = reviewFields(scan, draft, answers.items, job, details);
    const { prepared, questions, pending, values, countries } = review;
    const compact = !!(scan?.platform && (session?.documents || application.autoFillJob));
    const reviewItems = filterReview(prepared, compact ? "all" : filter, draft, compact);
    const { shown } = reviewItems;
    const edited = compact ? reviewItems.edited.filter((item) => item.field.required) : reviewItems.edited;
    const letter = job?.answers.findLast((a) => a.question === "Cover Letter");
    const slot = fields.find((f) => f.letter);
    const required = fields.filter((f) => f.required).length;
    const remaining = shown.filter(({ field }) => !letter || field !== slot || details?.letter === "skip");
    const priority = remaining.filter(({ field }) => field.required || field.unverified);
    const optional = remaining.filter(({ field }) => !field.required && !field.unverified);
    const manual = prepared.filter((p) => p.policy.manual).length;
    function list(items: typeof shown) {
        return (
            <ReviewList
                scan={scan}
                scanError={scanError}
                job={job}
                inSession={!!session}
                prepared={prepared}
                shown={items}
                compact={compact}
                group={compact && edited.length > 1 ? edited : []}
                confirm={() => void applyEdits(edited)}
                fresh={fresh}
                showAll={() => void filterBy("all")}
                loading={loading}
                busy={busy}
                details={details}
                run={run}
                draft={draft}
                update={update}
                openDetails={openDetails}
            />
        );
    }
    const preferences = (
        <>
            {details &&
                job &&
                !busy &&
                countries.map((country) => (
                    <WorkAuthorization
                        key={country}
                        country={country}
                        details={details}
                        job={job}
                        questions={questions}
                        edits={edits}
                        reuse={!!settings?.reuse}
                        saveDetails={saveDetails}
                        setAutofilling={setAutofilling}
                        run={run}
                        report={report}
                        warn={warn}
                    />
                ))}
        </>
    );
    return (
        <>
            <StepSummary
                status={status}
                application={application}
                review={review}
                busy={busy}
                loading={loading}
                autofilling={autofilling}
                run={run}
                skipLetter={details?.letter === "skip"}
                profileReady={answers.ready && !!details && !answers.error}
                profileError={answers.error || (details === null ? "Could not load contact details." : "")}
            />
            <div
                className={compact ? "ga-compact" : undefined}
                hidden={autofilling || status.starting || status.advancing}
            >
                {!compact && job && (
                    <>
                        {values.length > 1 && (
                            <div className="ga-row">
                                <small>
                                    {values.length} ready · {fields.length - values.length} to review
                                </small>
                                <button
                                    type="button"
                                    className="ga-link"
                                    disabled={busy}
                                    onClick={() => void run({ action: "batch", jobId: job.id, values })}
                                >
                                    Fill application
                                </button>
                            </div>
                        )}
                        {adding.map((button) => {
                            const { total, count } = missingRows(button, job.history);
                            return (
                                count > 0 && (
                                    <div
                                        className="ga-match"
                                        key={button.id}
                                    >
                                        <p>
                                            {button.count} {button.section} rows on page · {total} in profile
                                        </p>
                                        <SudoButton
                                            type="button"
                                            size="small"
                                            isDisabled={busy}
                                            onClick={() =>
                                                void run({
                                                    action: "add",
                                                    jobId: job.id,
                                                    id: button.id,
                                                    section: button.section,
                                                    count,
                                                })
                                            }
                                        >
                                            Add {count} {button.section} {count === 1 ? "row" : "rows"}
                                        </SudoButton>
                                    </div>
                                )
                            );
                        })}
                    </>
                )}

                {!compact && preferences}
                {!compact && (fields.length > 1 || (!!fields.length && filter !== "all")) && (
                    <div className="ga-row ga-review">
                        <select
                            aria-label="Review questions"
                            value={filter}
                            onChange={(e) => void filterBy(e.target.value)}
                        >
                            <option value="all">All remaining ({fields.length})</option>
                            <option value="questions">Needs your input ({questions.length})</option>
                            <option value="required">Required ({required})</option>
                            <option value="answers">Answer here ({fields.length - manual})</option>
                            <option value="site">On site ({manual})</option>
                        </select>
                        {!!edited.length && (
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy || !fresh || edited.some((p) => p.plan.blocked)}
                                onClick={() => void applyEdits(edited)}
                            >
                                Apply my answers ({edited.length})
                            </button>
                        )}
                    </div>
                )}
                {!compact && !session && prepared.some(({ policy }) => policy.showDraft) && (
                    <p>Drafts use your job and confirmed experience with OpenAI.</p>
                )}
                {!compact && !session && !!pending.length && (
                    <div className="ga-match">
                        <p>Match {pending.length} field labels with AI. Answers stay local.</p>
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={busy || loading}
                            onClick={() =>
                                void run({ action: "match", jobId: job?.id, ids: pending.map((p) => p.field.id) })
                            }
                        >
                            Match fields
                        </SudoButton>
                    </div>
                )}

                {compact ? (
                    <>
                        {!!priority.length && list(priority)}
                        {!!optional.length && (
                            <details
                                className="ga-document"
                                key={scan.step}
                            >
                                <summary>Optional ({optional.length})</summary>
                                {list(optional)}
                            </details>
                        )}
                    </>
                ) : (
                    list(shown)
                )}
                {letter && job && (details?.letter || session?.documents) && details?.letter !== "skip" && (
                    <details
                        className={slot ? "ga-card" : "ga-document"}
                        open={!!slot}
                    >
                        <summary>{slot ? "Review cover letter" : "View cover letter"}</summary>
                        <p style={{ whiteSpace: "pre-wrap" }}>{letter.text}</p>
                        {slot && (
                            <SudoButton
                                type="button"
                                size="small"
                                isDisabled={busy}
                                onClick={() =>
                                    void run({
                                        action: "letter",
                                        id: slot.id,
                                        jobId: job.id,
                                        reviewed: letter.text,
                                        documents: session?.documents,
                                    })
                                }
                            >
                                Attach reviewed PDF
                            </SudoButton>
                        )}
                    </details>
                )}
                {compact && countries.length > 0 && (
                    <details className="ga-document">
                        <summary>Work authorization preferences</summary>
                        {preferences}
                    </details>
                )}
            </div>
        </>
    );
}
