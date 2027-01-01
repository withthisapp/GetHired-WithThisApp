/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Review List
 */

import { SudoButton } from "@sudoui-react/button/styled";
import { contextKind } from "@get-hired/career-application";
import { RuleAnswer } from "./rule-answer.tsx";
import { fieldEdits } from "./field-edits.ts";
import { Suggestion } from "./field.tsx";
import { chooseHistoryRow, type FieldReview } from "./review.ts";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";

type ReviewListProps = Pick<FormProps, "loading" | "busy" | "details" | "run" | "draft" | "update" | "openDetails"> &
    Pick<ReturnType<typeof useAutofill>, "scan" | "scanError"> & {
        job: FormProps["application"]["materials"];
        inSession: boolean;
        compact: boolean;
        group: FieldReview["prepared"];
        fresh: boolean;
        confirm(): void;
        prepared: FieldReview["prepared"];
        shown: FieldReview["prepared"];
        showAll(): void;
    };
export function ReviewList({
    scan,
    scanError,
    job,
    inSession,
    compact,
    group: batch,
    fresh,
    confirm,
    prepared,
    shown,
    showAll,
    loading,
    busy,
    details,
    run,
    draft,
    update,
    openDetails,
}: ReviewListProps) {
    const { edits, remember } = draft;
    const locked = busy || loading || scanError || !fresh;
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    if (!scan || (!fields.length && (inSession || scan.final || scan.completed))) {
        return null;
    }
    if (!fields.length && !adding.length && !scan.resume && !scan.resumeStatus) {
        return (
            <div className="ga-empty">
                <h3>No empty fields found</h3>
                <p>Open an application form or analyze a job description in Job &amp; resume.</p>
            </div>
        );
    }
    if (!shown.length && fields.length) {
        return (
            <button type="button" className="ga-link" onClick={showAll}>
                No more questions in this view. Show all remaining fields
            </button>
        );
    }
    return shown.map((item, i) => {
        const { field, rule, prompt, group, index, entries } = item;
        const changes = fieldEdits(field.id, draft, update);
        const getRuleStatus = () => {
            if (!rule) {
                return "";
            }
            if (rule.skip && settings?.reuse && edits[field.id] === undefined) {
                return "Skipped · Not currently employed here";
            }
            if (rule.value && settings?.reuse) {
                return "Ready to fill";
            }
            return "Review in My details";
        };
        return (
            <div key={field.id}>
                {!!entries.length && shown.findIndex((p) => p.group === group) === i && (
                    <label className="ga-source">
                        {field.section} row {(field.row ?? 0) + 1}
                        <select
                            disabled={locked}
                            value={entries[index] ? index : -1}
                            onChange={(event) => {
                                const pending = prepared.some(
                                    (p) => p.group === group && edits[p.field.id] !== undefined,
                                );
                                if (
                                    !pending ||
                                    window.confirm("Discard all unsent answers for this row, including hidden fields?")
                                ) {
                                    update(chooseHistoryRow(draft, prepared, group, Number(event.target.value)));
                                }
                            }}
                        >
                            <option value={-1}>Enter manually</option>
                            {entries.map((e, n) => (
                                <option key={n} value={n}>
                                    {e.title} · {e.organization || e.start}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                {rule && (!compact || rule.value || rule.skip) && (
                    <small>
                        {rule.reason} · {getRuleStatus()}
                    </small>
                )}
                {!compact && contextKind(field) && (
                    <button type="button" className="ga-link" onClick={openDetails}>
                        Manage automatic answers
                    </button>
                )}
                {prompt && job && details && !Object.hasOwn(remember, field.id) ? (
                    <RuleAnswer
                        field={field}
                        prompt={prompt}
                        job={job}
                        details={details}
                        draft={draft}
                        update={update}
                        busy={locked}
                        run={run}
                        reuse={settings?.reuse}
                    />
                ) : (
                    <Suggestion
                        compact={compact}
                        grouped={batch.includes(item)}
                        key={job?.id}
                        item={item}
                        jobId={job?.id}
                        employer={job?.employer ?? scan.memoryJob?.employer}
                        edited={edits[field.id] !== undefined}
                        edits={changes}
                        busy={locked}
                        run={run}
                        openDetails={openDetails}
                    />
                )}
                {batch.at(-1) === item && (
                    <div className="ga-confirm">
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={locked || !fresh || batch.some((p) => p.plan.blocked)}
                            onClick={confirm}
                        >
                            Confirm &amp; fill {batch.length} answers
                        </SudoButton>
                    </div>
                )}
                {prompt && Object.hasOwn(remember, field.id) && (
                    <button type="button" className="ga-link" disabled={locked} onClick={changes.createRule}>
                        Create a reusable rule
                    </button>
                )}
            </div>
        );
    });
}
