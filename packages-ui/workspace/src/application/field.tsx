/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Field
 */

import type { SavedAnswer } from "@get-hired/career-profile/answers";
import { contacts } from "@get-hired/career-profile";
import { localMapping, type fieldPolicy, type Remember, type Field } from "@get-hired/career-application";
import type { Request, Result } from "@get-hired/agent-assistant";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, ChevronRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { Sources } from "./sources.tsx";

type Answer = Extract<Result, { kind: "answer" }>;
export function Suggestion({ field, policy, value, setEdit, jobId, busy, run, openDetails, saved, remember, setRemember, edited }: {
    saved?: SavedAnswer; remember?: Remember; setRemember: (scope?: Remember) => void; edited: boolean;
    field: Field; policy: ReturnType<typeof fieldPolicy>; value: string; setEdit: (value: string) => void; jobId?: string; busy: boolean;
    run: (request: Request) => Promise<Result>; openDetails: () => void;
}) {
    const [draft, setDraft] = useState<Answer>();
    const { mapping, review, manual, contact, skill } = policy;
    const canDraft = policy.showDraft;
    const select = field.kind === "select";
    const scopes = policy.memoryScopes.filter(scope => policy.canSave(scope, value, jobId));
    const canSave = scopes.length > 0 && (edited || !saved && !contact);
    const scope = canSave && remember && scopes.includes(remember) ? remember : undefined;
    return <div className="ga-card">
        <label htmlFor={field.id}>{field.label}</label>
        {field.limit !== undefined && <small>{value.length} / {field.limit} characters</small>}
        {manual ? <p>Answer this directly on the site.</p> : <>
            {contact && <small>{contacts[contact]} · {localMapping(field) ? "Local match" : "AI match"}</small>}
            {saved && <small className="ga-memory">{saved.jobId ? "Saved for this job" : "Saved preference"} · {saved.question}</small>}
            {saved && !value && select && <small>Choose an available option. The saved value may not match this menu.</small>}
            {mapping === "preference" && !value && <p>What would you like to answer? Enter your preference below.</p>}
            {review && <p>Check this answer for the current employer. Confirm it individually each time.</p>}
            {skill && <p>Suggest sends the label and matching confirmed skill tags to Luna and Sol in up to 3 requests.</p>}
            {!field.section && !value && !skill && !contact && !draft && !canDraft && !review && !saved && mapping !== "preference" && <p>Review manually or try Match fields.</p>}
            {contact && !value && <button type="button" className="ga-link" onClick={openDetails}>
                Add {contacts[contact].toLowerCase()} to My details <ChevronRight size={14}/></button>}
            {select ? <select id={field.id} disabled={busy} value={value} onChange={e => setEdit(e.target.value)}>
                <option value="">Choose an option</option>
                {field.options.map((o, i) => <option key={i} value={o.text}>{o.text}</option>)}
            </select> : (draft || field.kind === "textarea") ?
                <textarea id={field.id} rows={draft ? 6 : 2} disabled={busy} placeholder="Write your answer" value={value}
                    onChange={e => setEdit(e.target.value)}/> :
                <input id={field.id} value={value} disabled={busy} placeholder="Enter a value" onChange={e => setEdit(e.target.value)}/>}
            {canSave && <label className="ga-remember">Remember this answer
                <select disabled={busy} value={scope ?? ""} onChange={e => setRemember((e.target.value || undefined) as Remember | undefined)}>
                    <option value="">Use once</option>
                    {contact ? <option value={contact}>Update My details · {contacts[contact]}</option> : <>
                        {scopes.includes("shared") && <option value="shared">Across jobs</option>}
                        {scopes.includes("job") && <option value="job">This job only</option>}
                    </>}
                </select>
            </label>}
            {scope && <small>Save on this device without extra encryption. A saved answer for the same question and scope will be replaced.</small>}
            {draft && <><small>Sol draft · Check every claim before filling.</small><Sources items={draft.sources}/></>}
            <div className="ga-row">
                {skill && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "option", id: field.id });
                    if (result.kind === "option") setEdit(result.value);
                }}><Sparkles size={14}/>Suggest option</button>}
                {canDraft && !select && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "draft", id: field.id, jobId });
                    if (result.kind === "answer") { setDraft(result); setEdit(result.text); }
                }}><Sparkles size={14}/>Draft answer</button>}
                <SudoButton type="button" variant="outline" size="small" isDisabled={busy || !policy.canFill(value, review)}
                    onClick={() => run({ action: "fill", id: field.id, value, confirmed: review ? true : undefined,
                        remember: scope, jobId: scope === "job" ? jobId : undefined })}><Check size={14}/>
                    {scope ? "Save & fill" : review ? "Confirm & fill" : "Fill field"}</SudoButton>
            </div>
        </>}
    </div>;
}
