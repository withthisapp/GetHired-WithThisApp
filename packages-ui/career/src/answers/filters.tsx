/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Answers
 * @description Filters
 */

import { lifetimes, memoryIssue, type Lifetime, type ApplicationFact } from "@get-hired/career-profile/answers";
import type { AnswerState } from "./use-answers.ts";

export function AnswerFilters({
    items,
    disabled,
    filters,
}: {
    items: ApplicationFact[];
    disabled: boolean;
    filters: AnswerState["filters"];
}) {
    const { scope, filter, issues, review, query, search } = filters;
    return (
        <div className="cp-row">
            <label>
                Search memory
                <input
                    type="search"
                    value={query}
                    disabled={disabled}
                    onChange={(e) => void search(e.target.value)}
                    placeholder="Question, company or answer"
                />
            </label>
            <label>
                Memory scope
                <select
                    value={scope}
                    disabled={disabled}
                    onChange={(e) => void filter(e.target.value)}
                >
                    <option value="all">All answers</option>
                    <option value="shared">Across jobs</option>
                    <option value="company">Company only</option>
                    <option value="job">Job only</option>
                </select>
            </label>
            <button
                type="button"
                className="cp-link"
                disabled={disabled}
                aria-pressed={issues}
                onClick={() => void review(!issues)}
            >
                {issues ? "Show all" : "Needs review (" + items.filter((a) => memoryIssue(a)).length + ")"}
            </button>
        </div>
    );
}

export function Renewal({
    renewal,
    busy,
    editing,
}: {
    renewal: AnswerState["renewal"];
    busy: boolean;
    editing: boolean;
}) {
    const { count, lifetime, schedule, renew, clear } = renewal;
    if (!count) {
        return null;
    }
    return (
        <div className="cp-row">
            <label>
                Review selected answers again
                <select
                    value={lifetime}
                    disabled={busy}
                    onChange={(e) => void schedule(e.target.value as Lifetime)}
                >
                    {lifetimes.map((t) => (
                        <option
                            key={t}
                            value={t}
                        >
                            {t === "always" ? "No scheduled review" : "After " + t + " days"}
                        </option>
                    ))}
                </select>
            </label>
            <button
                type="button"
                className="cp-link"
                disabled={busy || !!editing}

                onClick={() => void renew().catch(reportError)}
            >
                Confirm and renew {count} from today
            </button>
            <button
                type="button"
                className="cp-link"
                onClick={clear}
            >
                Clear selection
            </button>
        </div>
    );
}
