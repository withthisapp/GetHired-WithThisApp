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
    const { edits, remember } = draft;
    const { materials: job, autofill: session } = application;
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [filter, filterBy] = useState("all");

    const review = reviewFields(scan, draft, answers.items, job, details);
    const { prepared, questions, pending, values, countries } = review;
    const { shown, edited } = filterReview(prepared, filter, draft);
    const letter = job?.answers.findLast((a) => a.question === "Cover Letter");
    const slot = fields.find((f) => f.letter);
    const required = fields.filter((f) => f.required).length;
    const manual = prepared.filter((p) => p.policy.manual).length;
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
                profileReady={answers.ready && !!details && !answers.error}
            />
            {letter && job && details?.letter && details.letter !== "skip" && (
                <details
                    className="ga-card"
                    open={!!slot}
                >
                    <summary>Cover letter · Sol</summary>
                    <p style={{ whiteSpace: "pre-wrap" }}>{letter.text}</p>
                    {slot && (
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={busy}
                            onClick={() =>
                                void run({ action: "letter", id: slot.id, jobId: job.id, reviewed: letter.text })
                            }
                        >
                            Attach reviewed PDF
                        </SudoButton>
                    )}
                </details>
            )}
            {answers.error && <p role="alert">{answers.error}</p>}
            {settings?.learn && !!fields.length && (
                <small>
                    Automatic memory is on. Review saved answers in My details or choose Use once before filling.
                </small>
            )}
            {prepared.some((p) => p.saved || remember[p.field.id]) && (
                <p>
                    Check saved answers and your edits. Only enabled profile rules can fill protected answers
                    automatically.
                </p>
            )}
            {job && (
                <>
                    {!!values.length && (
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
            {session && !!fields.length && !busy && <strong>{fields.length} remaining to review</strong>}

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
            {!!questions.length && !busy && filter !== "questions" && (
                <div className="ga-match ga-ask">
                    <p role="status">
                        {questions.length === 1
                            ? "One question needs your input."
                            : questions.length + " questions need your input."}{" "}
                        {questions.filter((p) => p.field.required).length} required. Review how each answer will be
                        remembered.
                    </p>
                    <button
                        type="button"
                        className="ga-link"
                        onClick={() => void filterBy("questions")}
                    >
                        Answer questions
                    </button>
                </div>
            )}
            {!!fields.length && (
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
            {!session && prepared.some(({ policy }) => policy.showDraft) && (
                <p>
                    Drafting sends the question, selected job context and confirmed experience to OpenAI in up to 4
                    requests.
                </p>
            )}
            {!session && !!pending.length && (
                <div className="ga-match">
                    <p>
                        Send {pending.length} field labels, types and instructions to Luna in batches of up to 8. Sol
                        checks proposed matches to saved questions. Answers stay local.
                    </p>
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

            <ReviewList
                scan={scan}
                scanError={scanError}
                job={job}
                inSession={!!session}
                prepared={prepared}
                shown={shown}
                showAll={() => void filterBy("all")}
                loading={loading}
                busy={busy}
                details={details}
                run={run}
                draft={draft}
                update={update}
                openDetails={openDetails}
            />
        </>
    );
}
