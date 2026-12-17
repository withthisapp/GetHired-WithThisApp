/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Form
 */

import { suggestField, type AddRow, type Materials, type Field } from "@get-hired/career-application";
import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { Details } from "@get-hired/career-profile";
import type { SavedAnswers } from "@get-hired/ui-career/state";
import { SudoButton } from "@sudoui-react/button/styled";
import { useEffect, useState } from "react";
import { Suggestion } from "./field.tsx";
import type { PanelDraft, UpdateDraft } from "./state.ts";

export function ApplicationForm({ version, draft, update, job, assistant, answers, details, busy, loading, run, openDetails }: {
    version?: number; draft: PanelDraft; update: UpdateDraft; job?: Materials; assistant: AssistantAPI; answers: SavedAnswers;
    details?: Details | null; busy: boolean; loading: boolean; run(request: Request): Promise<Result>; openDetails(): void;
}) {
    const { rows, edits, matches, remember } = draft;
    const [adding, setAdding] = useState<AddRow[]>([]);
    const [fields, setFields] = useState<Field[]>([]);
    const [scanError, setScanError] = useState(false);
    const prepared = fields.map(field => suggestField(field, matches[field.id], edits[field.id], rows, answers.items, job, details));
    const pending = prepared.filter(({ field, policy, saved }) => policy.allowMatch && !saved && !edits[field.id]);
    const values = prepared.flatMap(({ field, policy, value, saved }) =>
        policy.canBatch(value, saved, remember[field.id]) ? [{ id: field.id, value }] : []);
    useEffect(() => {
        if (loading || busy) return;
        let disposed = false;
        async function refresh() {
            const result = await assistant.run({ action: "scan" }).catch(() => undefined);
            if (disposed) return;
            setScanError(result?.kind !== "fields");
            setAdding(result?.kind === "fields" ? result.add : []);
            setFields(result?.kind === "fields" ? result.fields : []);
        }
        void refresh();
        return () => { disposed = true; };
    }, [assistant, loading, busy, version]);

    return <>
        {answers.error && <p role="alert">{answers.error}</p>}
        {prepared.some(p => p.saved || remember[p.field.id]) && <p>Review saved answers and fill them individually. Fill application skips these fields.</p>}
        {job && <>
            <div className="ga-card ga-materials">
                <strong>{values.length} ready · {fields.length - values.length} to review</strong>
                <p>Review the job and values below. Clear a value to skip it. Sites may save changes immediately.</p>
                <SudoButton type="button" size="small" isDisabled={busy || !values.length}
                    onClick={() => run({ action: "batch", jobId: job.id, values })}>Fill application</SudoButton>
            </div>
            {adding.map(button => {
                const total = job.history.filter(e => e.kind === button.section).length;
                const count = Math.min(20, total - button.count);
                return count > 0 && <div className="ga-match" key={button.id}>
                    <p>{button.count} {button.section} rows on page · {total} in profile</p>
                    <SudoButton type="button" size="small" isDisabled={busy} onClick={() =>
                        run({ action: "add", jobId: job.id, id: button.id, section: button.section, count })}>
                        Add {count} {button.section} {count === 1 ? "row" : "rows"}
                    </SudoButton>
                </div>;
            })}
        </>}
        {!job && <p>Review each value before you fill it. Sites may save changes immediately.</p>}
        {prepared.some(({ policy }) => policy.showDraft) &&
            <p>Drafting sends the question, selected job context and confirmed experience to OpenAI in up to 4 requests.</p>}
        {!!pending.length && <div className="ga-match">
            <p>Send {pending.length} unmatched field labels and types plus eligible saved question labels to Luna and Sol in up to 3 requests. Answers stay local.</p>
            <SudoButton type="button" size="small" isDisabled={busy || loading}
                onClick={() => run({ action: "match", ids: pending.map(p => p.field.id) })}>Match fields</SudoButton>
        </div>}
        {loading ? <p>Loading page…</p> : scanError ? <p>Could not scan this page.</p> :
            !fields.length && !adding.length ? <div className="ga-empty"><h3>No empty fields found</h3>
                <p>Open an application form or analyze a job description in Job &amp; resume.</p></div> :
            prepared.map(({ field, policy, group, index, entries, value, saved }, i) =>
                <div key={field.id}>
                    {!!entries.length && prepared.findIndex(p => p.group === group) === i &&
                        <label className="ga-source">{field.section} row {(field.row ?? 0) + 1}
                            <select disabled={busy} value={entries[index] ? index : -1} onChange={event => {
                                const index = Number(event.target.value);
                                const next = { ...edits };
                                for (const p of prepared) if (p.group === group) delete next[p.field.id];
                                update({ rows: { ...rows, [group]: index }, edits: next });
                            }}>
                                <option value={-1}>Enter manually</option>
                                {entries.map((e, n) => <option key={n} value={n}>{e.title} · {e.organization || e.start}</option>)}
                            </select>
                        </label>}
                    <Suggestion key={job?.id} field={field} policy={policy} value={value} jobId={job?.id}
                        saved={saved} remember={remember[field.id]} edited={edits[field.id] !== undefined}
                        setRemember={scope => update({ remember: { ...remember, [field.id]: scope } })}
                        setEdit={text => update({ edits: { ...edits, [field.id]: text } })}
                        busy={busy} run={run} openDetails={openDetails}/>
                </div>)}
    </>;
}
