/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Answers
 */

import { expiration, lifetimes, memoryIssue, type Lifetime, type SavedAnswer } from "@get-hired/career-profile/answers";
import { SudoButton } from "@sudoui-react/button/styled";
import { useState } from "react";
import type { SavedAnswers } from "./state.ts";
import "./career.css";

export function ApplicationPreferences({ answers }: { answers: SavedAnswers }) {
    const [editing, edit] = useState<{ id: string; text: string; removing: boolean; lifetime?: Lifetime }>();
    const [busy, lock] = useState(false);
    const [checked, select] = useState<string[]>([]);
    const [lifetime, schedule] = useState<Lifetime>("90");
    const [message, notify] = useState("");
    const [query, search] = useState("");
    const [scope, filter] = useState("all");
    const [issues, review] = useState(false);
    const items = answers.items.filter(a => (!issues || memoryIssue(a)) &&
        (scope === "all" || scope === (a.jobId ? "job" : a.company ? "company" : "shared")) &&
        [a.question, a.job, a.answer, a.company, a.proposed, a.condition].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
    const selected = items.flatMap(a => checked.includes(a.id) && !a.proposed && a.updated !== undefined ? [{ id: a.id, updated: a.updated }] : []);
    async function resolve(a: SavedAnswer, accept: boolean) {
        if (busy || a.updated === undefined) return;
        lock(true);
        const ok = await answers.refresh({ action: "resolve", id: a.id, updated: a.updated, accept });
        lock(false);
        if (ok) notify(accept ? "New answer confirmed." : "Previous answer confirmed.");
    }
    return <details className="cp-panel cp-defaults cp-answers">
        <summary>Application preferences <small>{answers.items.length} saved answers</small></summary>
        <p>Application memory is stored locally. Expired and conflicting answers stay here for review. Only eligible shared question labels are used for AI matching.</p>
        {!!answers.items.length && <div className="cp-row">
            <label>Search memory<input type="search" value={query} disabled={busy || !!editing}
                onChange={e => search(e.target.value)} placeholder="Question, company or answer" /></label>
            <label>Memory scope<select value={scope} disabled={busy || !!editing} onChange={e => filter(e.target.value)}>
                <option value="all">All answers</option><option value="shared">Across jobs</option>
                <option value="company">Company only</option><option value="job">Job only</option>
            </select></label>
            <button type="button" className="cp-link" disabled={busy || !!editing} aria-pressed={issues}
                onClick={() => review(!issues)}>{issues ? "Show all" : "Needs review (" + answers.items.filter(a => memoryIssue(a)).length + ")"}</button>
        </div>}
        {!!selected.length && <div className="cp-row">
            <label>Review selected answers again<select value={lifetime} disabled={busy} onChange={e => schedule(e.target.value as Lifetime)}>
                {lifetimes.map(t => <option key={t} value={t}>{t === "always" ? "No scheduled review" : "After " + t + " days"}</option>)}
            </select></label>
            <button type="button" className="cp-link" disabled={busy || !!editing} onClick={async () => {
                lock(true);
                const ok = await answers.refresh({ action: "renew", items: selected, lifetime });
                lock(false);
                if (ok) { select([]); notify("Review dates updated."); }
            }}>Confirm and renew {selected.length} from today</button>
            <button type="button" className="cp-link" onClick={() => select([])}>Clear selection</button>
        </div>}
        {!items.length && !!answers.items.length && <p>No answers match this view.</p>}
        {answers.error && <p role="alert">{answers.error} <button type="button" className="cp-link"
            onClick={() => answers.refresh()}>Retry</button></p>}
        {message && <small role="status">{message}</small>}
        {items.map(a => <div className="cp-answer" key={a.id}>
            {!a.proposed && <label className="cp-row">
                <input type="checkbox" style={{ width: "auto" }} checked={checked.includes(a.id)}
                    disabled={busy || !!editing || !checked.includes(a.id) && checked.length >= 500}
                    onChange={e => select(e.target.checked ? [...checked, a.id] : checked.filter(id => id !== a.id))} />
                Select for review
            </label>}
            <strong>{a.question}</strong>
            <small>{a.job ?? (a.company ? "Only at " + a.company : "Across jobs")}{a.review && " · Confirm every time"}</small>
            {a.condition && <small>Only for this context · {a.condition}</small>}
            <small>{a.updated && "Updated " + new Date(a.updated).toLocaleDateString()}
                {Number.isFinite(expiration(a)) ? " · " + (memoryIssue(a) === "expired" ? "Expired " : "Review by ") +
                    new Date(expiration(a)).toLocaleDateString() : " · No scheduled reminder"}</small>
            {editing?.id === a.id ?
                <form className="cp-editor" onSubmit={async event => {
                    event.preventDefault();
                    if (busy) return;
                    lock(true);
                    const ok = await answers.refresh(editing.removing ? { action: "remove", id: a.id } :
                        { action: "edit", id: a.id, answer: editing.text, lifetime: editing.lifetime });
                    lock(false);
                    if (ok) { notify(editing.removing ? "Answer removed." : "Answer updated."); edit(undefined); }
                }}>
                    {editing.removing ? <p>Remove this saved answer? Existing website entries will stay unchanged.</p> :
                        <><label>Saved answer<textarea autoFocus required rows={3} maxLength={5000} value={editing.text}
                            onChange={e => edit({ ...editing, text: e.target.value })} /></label>
                            <label>Ask again<select value={editing.lifetime}
                                onChange={e => edit({ ...editing, lifetime: e.target.value as Lifetime })}>
                                {lifetimes.map(t => <option key={t} value={t}>{t === "always" ? "No scheduled reminder" : "After " + t + " days"}</option>)}
                            </select></label></>}
                    <div className="cp-row">
                        <button type="button" className="cp-link" disabled={busy} onClick={() => edit(undefined)}>Cancel</button>
                        <SudoButton size="small" type="submit" isDisabled={busy || !editing.removing && !editing.text.trim()}>
                            {editing.removing ? "Confirm removal" : "Save answer"}</SudoButton>
                    </div>
                </form> :
                <>
                    <p>{a.answer}</p>
                    {a.proposed && <div className="cp-conflict">
                        <strong>Answer changed on site</strong>
                        <p>{a.proposed}</p>
                        <small>Reuse is paused. Which answer should I remember?</small>
                        <div className="cp-row">
                            <button type="button" disabled={busy || !!editing} className="cp-link" onClick={() => resolve(a, false)}>Keep previous answer</button>
                            <button type="button" disabled={busy || !!editing} className="cp-link" onClick={() => resolve(a, true)}>Use new answer</button>
                        </div>
                    </div>}
                    <div className="cp-row">
                        <button type="button" className="cp-link" disabled={!!editing} onClick={() => {
                            notify(""); edit({ id: a.id, text: a.answer, lifetime: a.lifetime, removing: false });
                        }}>Edit answer</button>
                        <button type="button" className="cp-link" disabled={!!editing} onClick={() => {
                            notify(""); edit({ id: a.id, text: a.answer, removing: true });
                        }}>Remove answer</button>
                    </div>
                </>}
        </div>)}
    </details>;
}
