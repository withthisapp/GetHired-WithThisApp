/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Rule Answer
 */

import type { Request, Result } from "@get-hired/agent-assistant";
import { learnRule, suggestedValue, type Field, type Materials, type RulePrompt } from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import type { ApplicationDraft, UpdateDraft } from "./state.ts";

function dateAfter(days: number) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export function RuleAnswer({
    field,
    job,
    details,
    prompt,
    draft,
    update,
    busy,
    run,
    reuse,
}: {
    field: Field;
    job: Materials;
    details: Details;
    prompt: RulePrompt;
    draft: ApplicationDraft;
    update: UpdateDraft;
    busy: boolean;
    run(request: Request): Promise<Result>;
    reuse?: boolean | undefined;
}) {
    const { id } = field;
    const options = draft.memory[id];
    const edit = (value: string) => void update({ edits: { ...draft.edits, [id]: value } });
    const set = (patch: { limit?: string; until?: string }) =>
        void update({ memory: { ...draft.memory, [id]: { ...options, ...patch } } });
    let duration;
    if (prompt.kind === "pay") {
        duration = 90;
    } else if (prompt.kind === "questionnaire") {
        if (prompt.fact === "degree" || prompt.fact === "language") {
            duration = 365;
        } else {
            duration = 90;
        }
    } else {
        duration = undefined;
    }
    const until = duration ? (options?.until ?? dateAfter(duration)) : undefined;
    const limit = prompt.kind === "arrangement" && options?.limit ? Number(options.limit) : undefined;
    const rule = { scope: prompt.scope, until, limit };
    let value;
    if (prompt.kind === "arrangement") {
        if (limit === undefined) {
            value = "";
        } else {
            value = suggestedValue(field, prompt.amount <= limit ? "Yes" : "No");
        }
    } else {
        value = draft.edits[id]?.trim() ?? "";
    }
    const valid = value && value.length <= (field.limit ?? 5000) && learnRule(field, job, details, value, rule);
    const getRuleFields = () => {
        if (prompt.kind === "arrangement") {
            return (
                <>
                    <label>
                        Maximum {prompt.unit}
                        <input
                            id={id}
                            type="number"
                            min={0}
                            max={prompt.column === "days" ? 7 : 100}
                            step={1}
                            disabled={busy}
                            value={options?.limit ?? ""}
                            onChange={(e) => void set({ limit: e.target.value })}
                        />
                    </label>
                    <small role="status">
                        {valid ? "Will answer " + value : "Enter your limit to preview the answer."}
                    </small>
                </>
            );
        }
        if (prompt.kind === "pay") {
            return (
                <>
                    <input
                        id={id}
                        type="number"
                        disabled={busy}
                        min={0}
                        step="0.01"
                        placeholder="Full amount"
                        value={draft.edits[id] ?? ""}
                        onChange={(e) => void edit(e.target.value)}
                    />
                    <label>
                        Valid through
                        <input
                            type="date"
                            disabled={busy}
                            value={until}
                            min={dateAfter(0)}
                            onChange={(e) => void set({ until: e.target.value })}
                        />
                    </label>
                </>
            );
        }
        if (prompt.kind === "questionnaire") {
            return (
                <>
                    {field.kind === "select" ? (
                        <select
                            id={id}
                            value={value}
                            disabled={busy}
                            onChange={(e) => void edit(e.target.value)}
                        >
                            <option value="">Choose an answer</option>
                            {field.decision?.choices?.map((choice, i) => (
                                <option key={i}>{choice}</option>
                            ))}
                        </select>
                    ) : (
                        <textarea
                            id={id}
                            maxLength={Math.min(1000, field.limit ?? 1000)}
                            disabled={busy}
                            value={draft.edits[id] ?? ""}
                            onChange={(e) => void edit(e.target.value)}
                        />
                    )}
                    <label>
                        Valid through
                        <input
                            type="date"
                            disabled={busy}
                            value={until}
                            min={dateAfter(0)}
                            onChange={(e) => void set({ until: e.target.value })}
                        />
                    </label>
                </>
            );
        }
        if (prompt.column === "agency") {
            return (
                <input
                    id={id}
                    disabled={busy}
                    value={draft.edits[id] ?? ""}
                    onChange={(e) => void edit(e.target.value)}
                />
            );
        }
        return (
            <select
                id={id}
                disabled={busy}
                value={value}
                onChange={(e) => void edit(e.target.value)}
            >
                <option value="">Choose an answer</option>
                {["Yes", "No"]
                    .map((choice) => suggestedValue(field, choice))
                    .filter(Boolean)
                    .map((choice) => (
                        <option key={choice}>{choice}</option>
                    ))}
            </select>
        );
    };
    return (
        <div className="ga-card">
            <label htmlFor={id}>{field.label}</label>
            <small>
                {field.required ? "Required" : "Optional"} ·{" "}
                {prompt.kind === "questionnaire" && prompt.fact === "modules"
                    ? "Other modules · This job only"
                    : prompt.scope}
            </small>
            {prompt.kind === "questionnaire" && !field.decision?.context?.approved && (
                <small>Check the suggested category and scope before saving.</small>
            )}
            {field.help && <p>{field.help}</p>}
            {getRuleFields()}
            <small>
                {reuse ? "Fills future matches automatically." : "Automatic reuse is off."} Manage this rule in My
                details.
            </small>
            <div className="ga-row">
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={busy || !valid}
                    onClick={() => void run({ action: "fill", id, jobId: job.id, value, confirmed: true, rule })}
                >
                    Save rule & fill
                </SudoButton>
                <button
                    className="ga-link"
                    type="button"
                    disabled={busy}
                    onClick={() => void update({ remember: { ...draft.remember, [id]: undefined } })}
                >
                    Answer once instead
                </button>
            </div>
        </div>
    );
}
