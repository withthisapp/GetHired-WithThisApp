/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Answers
 */

import type { SavedAnswers } from "./state.ts";
import { useAnswers } from "./answers/use-answers.ts";
import { AnswerFilters, Renewal } from "./answers/filters.tsx";
import { AnswerRow } from "./answers/row.tsx";
import "./career.css";

export function ApplicationPreferences({ answers }: { answers: SavedAnswers }) {
    const state = useAnswers(answers);
    const { editing, busy, message, items } = state;
    return (
        <details className="cp-panel cp-defaults cp-answers">
            <summary>
                Application preferences <small>{answers.items.length} saved answers</small>
            </summary>
            <p>
                Application memory is stored locally. Expired and conflicting answers stay here for review. Only
                eligible shared question labels are used for AI matching.
            </p>
            {!!answers.items.length && (
                <AnswerFilters
                    items={answers.items}
                    disabled={busy || !!editing}
                    filters={state.filters}
                />
            )}
            <Renewal
                renewal={state.renewal}
                busy={busy}
                editing={!!editing}
            />
            {!items.length && !!answers.items.length && <p>No answers match this view.</p>}
            {answers.error && (
                <p role="alert">
                    {answers.error}{" "}
                    <button
                        type="button"
                        className="cp-link"
                        onClick={() => void answers.refresh()}
                    >
                        Retry
                    </button>
                </p>
            )}
            {message && <small role="status">{message}</small>}

            {items.map((answer) => (
                <AnswerRow
                    key={answer.id}
                    answer={answer}
                    state={state}
                />
            ))}
        </details>
    );
}
