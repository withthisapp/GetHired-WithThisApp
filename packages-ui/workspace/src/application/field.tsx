/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Field
 */

import { expiration, lifetimes, memoryIssue, type Lifetime, type SavedAnswer } from "@get-hired/career-profile/answers";
import { applicationFields as contacts } from "@get-hired/career-profile";
import { localMapping, type memoryAdvice, type memoryTarget, type fieldPolicy, type Remember, type Field } from "@get-hired/career-application";
import type { Request, Result, MemoryOptions } from "@get-hired/agent-assistant";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, ChevronRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { Sources } from "./sources.tsx";

type Answer = Extract<Result, { kind: "answer" }>;
export function Suggestion({ field, policy, value, setEdit, jobId, busy, run, openDetails, saved, plan, setRemember, edited, setOptions, staleDate, employer }: {
    plan: {
        advice: ReturnType<typeof memoryAdvice>; scopes: Remember[]; target: ReturnType<typeof memoryTarget>;
        save: MemoryOptions; blocked: boolean; automatic?: boolean; previousContact?: string; accepted: boolean
    };
    staleDate: boolean; employer?: string; setOptions(options: { lifetime?: Lifetime; replace?: string }): void;
    saved?: SavedAnswer; setRemember: (scope?: Remember) => void; edited: boolean;
    field: Field; policy: ReturnType<typeof fieldPolicy>; value: string; setEdit: (value: string, generated?: boolean) => void; jobId?: string; busy: boolean;
    run: (request: Request) => Promise<Result>; openDetails: () => void;
}) {
    const [draft, setDraft] = useState<Answer>();
    const { mapping, review, manual, contact, skill } = policy;
    const canDraft = policy.showDraft;
    const select = field.kind === "select";
    const { scopes, advice, target, save, blocked, accepted } = plan;
    const canSave = scopes.length > 0 && (edited || !saved && !contact);
    const scope = save.remember;
    const issue = saved && memoryIssue(saved);
    const possible = typeof mapping === "object" && mapping.confirm && saved && !issue;
    const days = saved && Math.ceil((expiration(saved) - Date.now()) / 86400000);
    const suggested = scopes.includes(advice.scope) ? advice.scope : scopes.includes("job") ? "job" : undefined;
    const scopeLabel = suggested === "job" ? "This job only" : suggested === "company" ? "This company" :
        suggested === "shared" ? "Across jobs" : "My details";
    return <div className="ga-card">
        <label htmlFor={field.id}>{field.label}</label>
        <small>{[field.required ? "Required" : "Optional", field.group,
        manual ? "Complete on site" : review ? "Needs confirmation" : undefined].filter(Boolean).join(" · ")}</small>
        {field.decision && <small>Luna · {field.decision.column ?? (typeof mapping === "object" ? "Saved answer" : mapping)} · {Math.round((typeof mapping === "object" && field.decision.reuse || field.decision.confidence) * 100)}%
            {field.decision.cached ? " · Cached" : ""}{field.decision.scope === "dependent" ? " · Check previous answer" : ""}</small>}
        {field.help && <p>{field.help}</p>}
        {field.unverified && <p className="ga-error">Could not verify this value. Check the site before trying again.</p>}
        {field.limit !== undefined && <small>{value.length} / {field.limit} characters</small>}
        {manual ? <p>{field.siteOnly ? "Use the site's control for this question." : "Answer this directly on the site."}</p> : <>
            {contact && <small>{contacts[contact]}{contact === "source" && field.source ? " · Detected source" : ""} · {!field.decision && localMapping(field) ? "Local match" : "AI match"}</small>}
            {saved && <small className="ga-memory">{saved.jobId ? "Saved for this job" : saved.company ? "Saved for " + saved.company : possible ? "Possible match" : typeof mapping === "object" ? "Matched preference" : "Saved preference"} · {saved.question}</small>}
            {saved && !issue && !review && <div className="ga-memory-alert">
                <strong>Previous answer · {saved.answer}</strong>
                {days !== undefined && Number.isFinite(days) && <small>Review in {days} {days === 1 ? "day" : "days"}</small>}
                {typeof mapping === "object" && mapping.convert && <p>Converted to the requested unit. The original answer stays unchanged.</p>}
                {possible && <p>Does this still apply? Use it once or edit your answer below.</p>}
            </div>}
            {saved?.condition && <small>Applies to {saved.condition}</small>}
            {saved && issue && <div className="ga-memory-alert" role="status">
                <strong>{issue === "expired" ? "Has this changed?" : "Two different answers"}</strong>
                <p>Previously saved · {saved.answer}</p>
                {saved.proposed && <p>Entered on site · {saved.proposed}</p>}
                <small>{issue === "expired" ? "This answer expired. Enter a current answer below." :
                    "Automatic reuse is paused. Choose an answer below or resolve it in Application preferences."}</small>
            </div>}
            {!saved && staleDate && <small>The start date in My details has passed. When could you start now?</small>}
            {saved && !issue && !value && select && <small>Choose an available option. The saved value may not match this menu.</small>}
            {mapping === "ask" && !value && <p>I’m uncertain about this question. What should I enter?</p>}
            {typeof mapping === "string" && /preference|^fact$/i.test(mapping) && !value && <p>What would you like to answer? Enter your preference below.</p>}
            {review && <p>Check this answer for the current employer. Confirm once here or manage automatic answers in My details.</p>}
            {skill && <p>Suggest sends the label and matching confirmed skill tags to Luna and Sol in up to 3 requests.</p>}
            {!field.section && !value && !skill && !contact && !draft && !canDraft && !review && !saved && !mapping && <p>Review manually or try Match fields.</p>}
            {contact && !value && <button type="button" className="ga-link" onClick={openDetails}>
                Add {contacts[contact].toLowerCase()} to My details <ChevronRight size={14} /></button>}
            {select && !field.custom ? <select id={field.id} disabled={busy} value={value} onChange={e => setEdit(e.target.value)}>
                <option value="">Choose an option</option>
                {field.options.map((o, i) => <option key={i} value={o.text}>{o.text}</option>)}
            </select> : (draft || field.kind === "textarea") ?
                <textarea id={field.id} rows={draft ? 6 : 2} disabled={busy} placeholder="Write your answer" value={value}
                    onChange={e => setEdit(e.target.value)} /> :
                <input id={field.id} value={value} disabled={busy} placeholder="Enter a value" onChange={e => setEdit(e.target.value)} />}
            {canSave && suggested && !scope && <div className="ga-row ga-suggest">
                <small>{advice.reason}</small>
                <button type="button" className="ga-link" disabled={busy} onClick={() => setRemember(suggested)}>
                    Use suggestion · {scopeLabel}
                </button>
            </div>}
            {canSave && <label className="ga-remember">Remember this answer
                <select disabled={busy} value={scope ?? ""} onChange={e => setRemember((e.target.value || undefined) as Remember | undefined)}>
                    <option value="">Use once</option>
                    {contact && scopes.includes(contact) && <option value={contact}>Update My details · {contacts[contact]}</option>}
                    {scopes.includes("shared") && <option value="shared">Across jobs</option>}
                    {scopes.includes("company") && <option value="company">Only at {employer}</option>}
                    {scopes.includes("job") && <option value="job">This job only</option>}
                </select>
            </label>}
            {scope && <small>{plan.automatic && "Automatic · "}Stored locally without extra encryption after a verified fill.</small>}
            {plan.previousContact && <label className="ga-replace">
                <input type="checkbox" disabled={busy} checked={accepted}
                    onChange={e => setOptions({ replace: e.target.checked ? save.replace : undefined })} />
                Replace “{plan.previousContact}” in My details with “{value}”
            </label>}
            {target && <>
                {target.condition && <small>Only for this context · {target.condition}</small>}
                <label className="ga-remember">Ask again
                    <select disabled={busy} value={save.lifetime} onChange={e => setOptions({ lifetime: e.target.value as Lifetime })}>
                        {lifetimes.map(t => <option key={t} value={t}>{t === "always" ? "No scheduled reminder" : "After " + t + " days"}</option>)}
                    </select>
                </label>
                {target.previous && <label className="ga-replace">
                    <input type="checkbox" disabled={busy} checked={accepted}
                        onChange={e => setOptions({ replace: e.target.checked ? save.replace : undefined })} />
                    Replace the saved answer “{target.previous.answer}” with “{value}”
                </label>}
            </>}
            {draft && <><small>Sol draft · Check every claim before filling.</small><Sources items={draft.sources} /></>}
            <div className="ga-row">
                {skill && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "option", id: field.id });
                    if (result.kind === "option") setEdit(result.value);
                }}><Sparkles size={14} />Suggest option</button>}
                {canDraft && !select && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "draft", id: field.id, jobId });
                    if (result.kind === "answer") { setDraft(result); setEdit(result.text, true); }
                }}><Sparkles size={14} />Draft answer</button>}
                <SudoButton type="button" variant="outline" size="small" isDisabled={busy || blocked || !policy.canFill(value, review)}
                    onClick={() => run({
                        action: "fill", id: field.id, value, confirmed: review ? true : undefined,
                        ...save
                    })}><Check size={14} />
                    {scope ? "Save & fill" : review ? "Confirm & fill" : saved && !issue && !edited ? "Use once" : "Fill field"}</SudoButton>
            </div>
        </>}
    </div>;
}
