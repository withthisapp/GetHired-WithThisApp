/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Field
 */

import { memoryIssue } from "@get-hired/career-profile/answers";
import type { Result } from "@get-hired/agent-assistant";
import type { FormProps } from "./state.ts";
import type { ReviewedField } from "./review.ts";
import type { FieldEdits } from "./field-edits.ts";
import { AnswerMemory } from "./answer-memory.tsx";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { Sources } from "./sources.tsx";
import { FieldLabel, FieldHelp } from "./field-help.tsx";

function FieldControl({
    item,
    busy,
    setEdit,
    hasDraft,
}: {
    item: ReviewedField;
    busy: boolean;
    setEdit: FieldEdits["setEdit"];
    hasDraft: boolean;
}) {
    const { field, value } = item;
    if (field.kind === "select" && !field.custom) {
        return (
            <select
                id={field.id}
                disabled={busy}
                value={value}
                onChange={(e) => void setEdit(e.target.value)}
            >
                <option value="">Choose an option</option>
                {field.options.map((o, i) => (
                    <option
                        key={i}
                        value={o.text}
                    >
                        {o.text}
                    </option>
                ))}
            </select>
        );
    }
    if (hasDraft || field.kind === "textarea") {
        return (
            <textarea
                id={field.id}
                rows={hasDraft ? 6 : 2}
                disabled={busy}
                placeholder="Write your answer"
                value={value}
                onChange={(e) => void setEdit(e.target.value)}
            />
        );
    }
    return (
        <input
            id={field.id}
            value={value}
            disabled={busy}
            placeholder="Enter a value"
            onChange={(e) => void setEdit(e.target.value)}
        />
    );
}

type Answer = Extract<Result, { kind: "answer" }>;

export function Suggestion({
    item,
    edits,
    edited,
    jobId,
    employer,
    busy,
    run,
    openDetails,
}: Pick<FormProps, "busy" | "run" | "openDetails"> & {
    item: ReviewedField;
    edits: FieldEdits;
    edited: boolean;
    jobId: string | undefined;
    employer: string | undefined;
}) {
    const { field, policy, value, saved, plan } = item;
    const { setEdit } = edits;
    const { save, blocked } = plan;
    const [draft, setDraft] = useState<Answer>();
    const { review, manual, skill } = policy;
    const canDraft = policy.showDraft;
    const select = field.kind === "select";
    const scope = save.remember;
    const issue = saved && memoryIssue(saved);
    const getFillLabel = () => {
        if (scope) {
            return "Save & fill";
        }
        if (review) {
            return "Confirm & fill";
        }
        if (saved && !issue && !edited) {
            return "Use once";
        }
        return "Fill field";
    };

    async function suggestOption() {
        const result = await run({ action: "option", id: field.id });
        if (result.kind === "option") {
            setEdit(result.value);
        }
    }

    async function draftAnswer() {
        const result = await run({ action: "draft", id: field.id, jobId });
        if (result.kind === "answer") {
            setDraft(result);
            setEdit(result.text, true);
        }
    }
    return (
        <div className="ga-card">
            <FieldLabel item={item} />
            {manual ? (
                <p>
                    {field.siteOnly ? "Use the site's control for this question." : "Answer this directly on the site."}
                </p>
            ) : (
                <>
                    <FieldHelp
                        item={item}
                        hasDraft={!!draft}
                        openDetails={openDetails}
                    />
                    <FieldControl
                        item={item}
                        busy={busy}
                        setEdit={setEdit}
                        hasDraft={!!draft}
                    />
                    <AnswerMemory
                        item={item}
                        employer={employer}
                        busy={busy}
                        edited={edited}
                        edits={edits}
                    />
                    {draft && (
                        <>
                            <small>Sol draft · Check every claim before filling.</small>
                            <Sources items={draft.sources} />
                        </>
                    )}
                    <div className="ga-row">
                        {skill && !value && (
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy}
                                onClick={() => void suggestOption().catch(reportError)}
                            >
                                <Sparkles size={14} />
                                Suggest option
                            </button>
                        )}
                        {canDraft && !select && !value && (
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy}
                                onClick={() => void draftAnswer().catch(reportError)}
                            >
                                <Sparkles size={14} />
                                Draft answer
                            </button>
                        )}
                        <SudoButton
                            type="button"
                            variant="outline"
                            size="small"
                            isDisabled={busy || blocked || !policy.canFill(value, review)}
                            onClick={() =>
                                void run({
                                    action: "fill",
                                    id: field.id,
                                    value,
                                    confirmed: review ? true : undefined,
                                    ...save,
                                })
                            }
                        >
                            <Check size={14} />
                            {getFillLabel()}
                        </SudoButton>
                    </div>
                </>
            )}
        </div>
    );
}
