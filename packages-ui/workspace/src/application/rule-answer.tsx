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
import type { PanelDraft, UpdateDraft } from "./state.ts";

function dateAfter(days: number) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export function RuleAnswer({ field, job, details, prompt, draft, update, busy, run, reuse }: {
    field: Field; job: Materials; details: Details; prompt: RulePrompt; draft: PanelDraft; update: UpdateDraft;
    busy: boolean; run(request: Request): Promise<Result>; reuse?: boolean;
}) {
    const { id } = field;
    const options = draft.memory[id];
    const edit = (value: string) => update({ edits: { ...draft.edits, [id]: value } });
    const set = (patch: { limit?: string; until?: string }) =>
        update({ memory: { ...draft.memory, [id]: { ...options, ...patch } } });
    const until = prompt.kind === "pay" ? options?.until ?? dateAfter(90) : undefined;
    const limit = prompt.kind === "arrangement" && options?.limit ? Number(options.limit) : undefined;
    const rule = { scope: prompt.scope, until, limit };
    const value = prompt.kind === "arrangement" ?
        limit === undefined ? "" : suggestedValue(field, prompt.amount <= limit ? "Yes" : "No") :
        draft.edits[id]?.trim() ?? "";
    const valid = value && value.length <= (field.limit ?? 5000) && learnRule(field, job, details, value, rule);
    return <div className="ga-card">
        <label htmlFor={id}>{field.label}</label>
        <small>{field.required ? "Required" : "Optional"} · {prompt.scope}</small>
        {field.help && <p>{field.help}</p>}
        {prompt.kind === "arrangement" ? <>
            <label>Maximum {prompt.unit}
                <input id={id} type="number" min={0} max={prompt.column === "days" ? 7 : 100} step={1}
                    disabled={busy} value={options?.limit ?? ""} onChange={e => set({ limit: e.target.value })} />
            </label>
            <small role="status">{valid ? "Will answer " + value : "Enter your limit to preview the answer."}</small>
        </> : prompt.kind === "pay" ? <>
            <input id={id} type="number" disabled={busy} min={0} step="0.01" placeholder="Full amount"
                value={draft.edits[id] ?? ""} onChange={e => edit(e.target.value)} />
            <label>Valid through<input type="date" disabled={busy} value={until} min={dateAfter(0)}
                onChange={e => set({ until: e.target.value })} /></label>
        </> : prompt.column === "agency" ?
            <input id={id} disabled={busy} value={draft.edits[id] ?? ""} onChange={e => edit(e.target.value)} /> :
            <select id={id} disabled={busy} value={value} onChange={e => edit(e.target.value)}>
                <option value="">Choose an answer</option>
                {["Yes", "No"].map(choice => suggestedValue(field, choice)).filter(Boolean).map(choice =>
                    <option key={choice}>{choice}</option>)}
            </select>}
        <small>{reuse ? "Fills future matches automatically." : "Automatic reuse is off."} Manage this rule in My details.</small>
        <div className="ga-row">
            <SudoButton type="button" size="small" isDisabled={busy || !valid}
                onClick={() => run({ action: "fill", id, jobId: job.id, value, confirmed: true, rule })}>Save rule & fill</SudoButton>
            <button className="ga-link" type="button" disabled={busy} onClick={() =>
                update({ remember: { ...draft.remember, [id]: undefined } })}>Answer once instead</button>
        </div>
    </div>;
}
