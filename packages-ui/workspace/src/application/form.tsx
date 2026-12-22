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
import type { useAutofill } from "./use-autofill.ts";

export function ApplicationForm(props: FormProps & { status: ReturnType<typeof useAutofill> }) {
    const { application, draft, update, answers, details, busy, loading, openDetails, autofilling } = props;

    const { status } = props;
    const { scan, scanError, fresh, applyEdits, run, warn } = status;
    const { edits } = draft;
    const { materials: job, autofill: session } = application;
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [filter, filterBy] = useState("priority");

    const review = reviewFields(scan, draft, answers.items, job, details);
    const { prepared, questions, pending, values, countries } = review;
    const supported = application.form && !!scan?.platform;
    const compact = supported && filter === "priority";
    const reviewItems = filterReview(prepared, compact ? "all" : filter, draft, compact);
    const { shown } = reviewItems;
    const edited = compact ? reviewItems.edited.filter((item) => item.field.required) : reviewItems.edited;
    const letter = job?.coverLetter;
    const { slot } = status.state;
    const showLetter = (details?.letter || status.documents) && details?.letter !== "skip";
    const required = fields.filter((f) => f.required).length;
    const remaining = shown.filter(({ field }) => !letter || !showLetter || field !== slot);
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
    const actions = (
        <>
            {job && (
                <>
                    {values.length > 1 && (
                        <div className="ga-row">
                            <small>
                                {values.length} ready · {fields.length - values.length} to review
                            </small>
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy || !fresh}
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
                                        isDisabled={busy || !fresh}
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

            {!session && prepared.some(({ policy }) => policy.showDraft) && (
                <p>Drafts use your job and confirmed experience with OpenAI.</p>
            )}
            {!session && !!pending.length && (
                <div className="ga-match">
                    <p>Match {pending.length} field labels with AI. Answers stay local.</p>
                    <SudoButton
                        type="button"
                        size="small"
                        isDisabled={busy || !fresh}
                        onClick={() =>
                            void run({ action: "match", jobId: job?.id, ids: pending.map((p) => p.field.id) })
                        }
                    >
                        Match fields
                    </SudoButton>
                </div>
            )}
        </>
    );
    const preferences = (
        <>
            {details &&
                job &&
                countries.map((country) => (
                    <WorkAuthorization
                        key={country}
                        country={country}
                        details={details}
                        job={job}
                        questions={questions}
                        edits={edits}
                        reuse={!!settings?.reuse}
                        busy={busy || !fresh}
                        saveCountry={status.saveCountry}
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
                aria-busy={autofilling || status.advancing}
            >
                {letter && showLetter && (
                    <details
                        className={slot ? "ga-card" : "ga-document"}
                        open={!!slot}
                    >
                        <summary>{slot ? "Review cover letter" : "View cover letter"}</summary>
                        <p style={{ whiteSpace: "pre-wrap" }}>{letter}</p>
                        {slot && (
                            <SudoButton
                                type="button"
                                size="small"
                                isDisabled={busy || !fresh}
                                onClick={() =>
                                    void run({
                                        action: "letter",
                                        id: slot.id,
                                        jobId: job.id,
                                        reviewed: letter,
                                        documents: status.documents,
                                    })
                                }
                            >
                                {slot.kind === "textarea" ? "Fill reviewed letter" : "Attach reviewed PDF"}
                            </SudoButton>
                        )}
                    </details>
                )}
                {!compact && preferences}
                {(fields.length > 1 || (!!fields.length && filter !== "all" && !compact)) && (
                    <div className="ga-row ga-review">
                        <select
                            aria-label="Review questions"
                            value={!supported && filter === "priority" ? "all" : filter}
                            onChange={(e) => void filterBy(e.target.value)}
                        >
                            {supported && <option value="priority">Required first</option>}
                            <option value="all">All remaining ({fields.length})</option>
                            <option value="questions">Needs your input ({questions.length})</option>
                            <option value="required">Required ({required})</option>
                            <option value="answers">Answer here ({fields.length - manual})</option>
                            <option value="site">On site ({manual})</option>
                        </select>
                        {!compact && !!edited.length && (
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
                {!compact && actions}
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
                    list(remaining)
                )}
                {compact && ((job && (values.length > 1 || adding.length > 0)) || (!session && pending.length > 0)) && (
                    <details className="ga-document">
                        <summary>More form actions</summary>
                        {actions}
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
