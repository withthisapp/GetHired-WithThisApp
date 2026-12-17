/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Answers
 */

import { SudoButton } from "@sudoui-react/button/styled";
import { useState } from "react";
import type { SavedAnswers } from "./state.ts";

export function ApplicationPreferences({ answers }: { answers: SavedAnswers }) {
    const [editing, edit] = useState<{ id: string; text: string; removing: boolean }>();
    const [busy, lock] = useState(false);
    const [message, notify] = useState("");
    return <details className="cp-panel cp-defaults cp-answers">
        <summary>Application preferences <small>{answers.items.length} saved answers</small></summary>
        <p>Save answers while reviewing a form. Shared answers can be suggested across jobs. Only the question labels of eligible shared answers can be used for AI matching.</p>
        {answers.error && <p role="alert">{answers.error} <button type="button" className="cp-link"
            onClick={() => answers.refresh()}>Retry</button></p>}
        {message && <small role="status">{message}</small>}
        {answers.items.map(a => <div className="cp-answer" key={a.id}>
            <strong>{a.question}</strong>
            <small>{a.job ?? "Across jobs"}{a.review && " · Confirm every time"}</small>
            {editing?.id === a.id ?
                <form className="cp-editor" onSubmit={async event => {
                    event.preventDefault();
                    if (busy) return;
                    lock(true);
                    const ok = await answers.refresh(editing.removing ? { action: "remove", id: a.id } :
                        { action: "edit", id: a.id, answer: editing.text });
                    lock(false);
                    if (ok) { notify(editing.removing ? "Answer removed." : "Answer updated."); edit(undefined); }
                }}>
                    {editing.removing ? <p>Remove this saved answer? Existing website entries will stay unchanged.</p> :
                        <label>Saved answer<textarea autoFocus required rows={3} maxLength={5000} value={editing.text}
                            onChange={e => edit({ ...editing, text: e.target.value })}/></label>}
                    <div className="cp-row">
                        <button type="button" className="cp-link" disabled={busy} onClick={() => edit(undefined)}>Cancel</button>
                        <SudoButton size="small" type="submit" isDisabled={busy || !editing.removing && !editing.text.trim()}>
                            {editing.removing ? "Confirm removal" : "Save answer"}</SudoButton>
                    </div>
                </form> :
                <>
                    <p>{a.answer}</p>
                    <div className="cp-row">
                        <button type="button" className="cp-link" disabled={!!editing} onClick={() => {
                            notify(""); edit({ id: a.id, text: a.answer, removing: false });
                        }}>Edit answer</button>
                        <button type="button" className="cp-link" disabled={!!editing} onClick={() => {
                            notify(""); edit({ id: a.id, text: a.answer, removing: true });
                        }}>Remove answer</button>
                    </div>
                </>}
        </div>)}
    </details>;
}
