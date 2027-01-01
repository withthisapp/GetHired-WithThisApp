/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Answers
 * @description Row
 */

import { expiration, memoryIssue, type ApplicationFact } from "@get-hired/career-profile/answers";
import { AnswerEditor } from "./editor.tsx";
import type { AnswerState } from "./use-answers.ts";

export function AnswerRow({
    answer,
    state,
}: {
    answer: ApplicationFact;
    state: Pick<AnswerState, "editing" | "busy" | "checked" | "select" | "resolve" | "begin" | "edit" | "save">;
}) {
    const { editing, busy, checked, select, resolve, begin, edit, save } = state;
    return (
        <div className="cp-answer">
            {!answer.proposed && (
                <label className="cp-row">
                    <input
                        type="checkbox"
                        aria-label={"Select for review · " + answer.question}
                        style={{ width: "auto" }}
                        checked={checked.includes(answer.id)}
                        disabled={busy || !!editing || (!checked.includes(answer.id) && checked.length >= 500)}
                        onChange={(e) =>
                            void select(
                                e.target.checked ? [...checked, answer.id] : checked.filter((id) => id !== answer.id),
                            )
                        }
                    />
                    Select for review
                </label>
            )}
            <strong>{answer.question}</strong>
            {answer.meaning.subject !== answer.question && <small>{answer.meaning.subject}</small>}
            {answer.meaning.qualifiers.length > 0 && (
                <small>{answer.meaning.qualifiers.map((q) => q.name + " · " + q.value).join(" / ")}</small>
            )}
            <small>
                {answer.job ?? (answer.company ? "Only at " + answer.company : "Across jobs")}
                {answer.review && " · Confirm every time"}
            </small>
            {answer.condition && <small>Only for this context · {answer.condition}</small>}
            <small>
                {
                    { site: "Entered on site", panel: "Saved in application details", review: "Reviewed in profile" }[
                        answer.source
                    ]
                }{" "}
                · {answer.updated && "Updated " + new Date(answer.updated).toLocaleDateString()}
                {Number.isFinite(expiration(answer))
                    ? " · " +
                      (memoryIssue(answer) === "expired" ? "Expired " : "Review by ") +
                      new Date(expiration(answer)).toLocaleDateString()
                    : " · No scheduled reminder"}
            </small>
            {editing?.id === answer.id ? (
                <AnswerEditor editing={editing} busy={busy} edit={edit} save={save} />
            ) : (
                <>
                    <p>{answer.answer}</p>
                    {answer.proposed && (
                        <div className="cp-conflict">
                            <strong>Answer changed on site</strong>
                            <p>{answer.proposed}</p>
                            <small>Reuse is paused. Which answer should I remember?</small>
                            <div className="cp-row">
                                <button
                                    aria-label={"Keep previous answer · " + answer.question}
                                    type="button"
                                    disabled={busy || !!editing}
                                    className="cp-link"
                                    onClick={() => void resolve(answer, false)}
                                >
                                    Keep previous answer
                                </button>
                                <button
                                    aria-label={"Use new answer · " + answer.question}
                                    type="button"
                                    disabled={busy || !!editing}
                                    className="cp-link"
                                    onClick={() => void resolve(answer, true)}
                                >
                                    Use new answer
                                </button>
                            </div>
                        </div>
                    )}
                    <div className="cp-row">
                        <button
                            aria-label={"Edit answer · " + answer.question}
                            type="button"
                            className="cp-link"
                            disabled={busy || !!editing}
                            onClick={() => void begin(answer, false)}
                        >
                            Edit answer
                        </button>
                        <button
                            aria-label={"Remove answer · " + answer.question}
                            type="button"
                            className="cp-link"
                            disabled={busy || !!editing}
                            onClick={() => void begin(answer, true)}
                        >
                            Remove answer
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
