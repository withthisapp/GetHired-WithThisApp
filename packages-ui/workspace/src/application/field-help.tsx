/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Field Help
 */

import { memoryIssue } from "@get-hired/career-profile/answers";
import { applicationFields as contacts } from "@get-hired/career-profile";
import { localMapping } from "@get-hired/career-application";
import type { ReviewedField } from "./review.ts";
import { PreviousAnswer } from "./answer-memory.tsx";
import { ChevronRight } from "lucide-react";

export function FieldLabel({ item }: { item: ReviewedField }) {
    const {
        field,
        policy: { mapping, manual, review },
        value,
    } = item;
    const getFieldHint = () => {
        if (manual) {
            return "Complete on site";
        }
        if (review) {
            return "Needs confirmation";
        }
        return undefined;
    };

    return (
        <>
            <label htmlFor={field.id}>{field.label}</label>
            <small>
                {[field.required ? "Required" : "Optional", field.group, getFieldHint()].filter(Boolean).join(" · ")}
            </small>
            {field.decision && (
                <small>
                    Luna · {field.decision.column ?? (typeof mapping === "object" ? "Saved answer" : mapping)} ·{" "}
                    {Math.round(
                        ((typeof mapping === "object" && field.decision.reuse) || field.decision.confidence) * 100,
                    )}
                    %{field.decision.cached ? " · Cached" : ""}
                    {field.decision.scope === "dependent" ? " · Check previous answer" : ""}
                </small>
            )}
            {field.help && <p>{field.help}</p>}
            {field.unverified && (
                <p className="ga-error">Could not verify this value. Check the site before trying again.</p>
            )}
            {field.limit !== undefined && (
                <small>
                    {value.length} / {field.limit} characters
                </small>
            )}
        </>
    );
}

export function FieldHelp({
    item,
    hasDraft,
    openDetails,
}: {
    item: ReviewedField;
    hasDraft: boolean;
    openDetails(): void;
}) {
    const { field, policy, value, saved, staleDate } = item;
    const { mapping, contact, skill, review, showDraft: canDraft } = policy;
    const select = field.kind === "select";
    const issue = saved && memoryIssue(saved);

    return (
        <>
            {contact && (
                <small>
                    {contacts[contact]}
                    {contact === "source" && field.source ? " · Detected source" : ""} ·{" "}
                    {!field.decision && localMapping(field) ? "Local match" : "AI match"}
                </small>
            )}

            {saved && (
                <PreviousAnswer
                    saved={saved}
                    policy={policy}
                    issue={issue}
                />
            )}
            {!saved && staleDate && <small>The start date in My details has passed. When could you start now?</small>}
            {saved && !issue && !value && select && (
                <small>Choose an available option. The saved value may not match this menu.</small>
            )}
            {mapping === "ask" && !value && <p>I’m uncertain about this question. What should I enter?</p>}
            {typeof mapping === "string" && /preference|^fact$/i.test(mapping) && !value && (
                <p>What would you like to answer? Enter your preference below.</p>
            )}
            {review && (
                <p>
                    Check this answer for the current employer. Confirm once here or manage automatic answers in My
                    details.
                </p>
            )}
            {skill && (
                <p>Suggest sends the label and matching confirmed skill tags to Luna and Sol in up to 3 requests.</p>
            )}
            {!field.section &&
                !value &&
                !skill &&
                !contact &&
                !hasDraft &&
                !canDraft &&
                !review &&
                !saved &&
                !mapping && <p>Review manually or try Match fields.</p>}
            {contact && !value && (
                <button
                    type="button"
                    className="ga-link"
                    onClick={openDetails}
                >
                    Add {contacts[contact].toLowerCase()} to My details <ChevronRight size={14} />
                </button>
            )}
        </>
    );
}
