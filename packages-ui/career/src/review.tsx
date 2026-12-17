/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Review
 */

import { contacts, entryLabels, type CareerAPI, type CareerProfile } from "@get-hired/career-profile";
import { reviewLimit, reviewRows, reviewSources, sourceLabel, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { labels } from "./editors.tsx";

type Row = ReturnType<typeof reviewRows>[number];

function Suggestion({ row, file }: { row: Row; file: string }) {
    if (row.kind === "contact") return <>
        <small>{contacts[row.contact.field]} · {sourceLabel(file, row.contact.page)}</small>
        <strong>{row.contact.value}</strong>
        {row.conflict && <span className="cp-conflict">{row.conflict}</span>}
    </>;
    if (row.kind === "skill") return <>
        <small>{row.skill.category ?? labels[row.skill.tag.type]} · {sourceLabel(file, row.skill.page)}</small>
        <strong>{row.skill.tag.name}</strong>
    </>;
    const { kind, title, organization, start, end, location, area, score, courses, role, url, summary, keywords } = row.role.fields;
    return <>
        <small>{entryLabels[kind]} · {sourceLabel(file, row.role.page)} · {row.role.quote}</small>
        <strong>{title} · {organization ?? "Independent project"} {[start, end].filter(Boolean).join(" – ")}</strong>
        <small>{[location, role, area, score, courses?.join(", "), url, summary, keywords?.join(", ")].filter(Boolean).join(" · ")}</small>
        {row.conflict && <span className="cp-conflict">{row.conflict}</span>}
        {row.bullet?.alternate && <small>Optional highlight · available for tailoring</small>}
        {row.bullet && <>
            <span>{row.bullet.statement}</span>
            {!!row.bullet.keywords?.length && <small>Search terms · {row.bullet.keywords.join(", ")}</small>}
            {row.bullet.page !== row.role.page && <small>{sourceLabel(file, row.bullet.page)}</small>}
            {!!row.bullet.tags.length && <small>Tags · {row.bullet.tags.map(t => t.name).join(", ")}</small>}
        </>}
    </>;
}

export function ProfileReview({ review, career, close, finish, reload, addFolder }: {
    addFolder: () => void;
    review: Review; career: CareerAPI; close: () => void;
    finish: (profile: CareerProfile) => void; reload: () => void;
}) {
    const [selected, setSelected] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    const [discard, setDiscard] = useState(false);
    const [error, setError] = useState("");
    const { draft, profile, details } = review;
    const rows = useMemo(() => reviewRows(review), [review]);
    const sources = reviewSources(draft);
    const skipped = sources.reduce((total, source) => total + source.skipped, 0);
    const checked = new Set(selected);
    function toggle(i: number) {
        const row = rows[i];
        if (checked.has(i)) return setSelected(selected.filter(n => n !== i));
        const keep = selected.filter(n => {
            const other = rows[n];
            return row.kind !== "contact" || other.kind !== "contact" || row.contact.field !== other.contact.field;
        });
        setSelected([...keep, i]);
    }
    const eligible = rows.flatMap((r, i) => r.duplicate || r.conflict ? [] : [i]);
    const duplicateCount = rows.filter(r => r.duplicate).length;

    async function submit(remove: boolean) {
        setBusy(true);
        setError("");
        try {
            if (remove) {
                if (!await career.discardImport(draft.id)) throw new Error();
                close();
                return;
            }
            const result = await career.confirmImport({ id: draft.id, revision: profile.revision, details, selected });
            if (result.ok) finish(result.profile);
            else setError(result.reason === "conflict" ? "Your profile changed. Reload and check your selections." :
                "Could not save the selection. Try again.");
        } catch { setError("Could not update this review. Try again."); }
        finally { setBusy(false); }
    }

    return <article className="cp cp-import">
        <div className="cp-row cp-heading">
            <div><h1 tabIndex={-1}>Profile review</h1><p>
                {sources.length === 1 ? draft.file : sources.length + " documents"} · Saved on this device</p></div>
            <div className="cp-row">
                {sources.length < reviewLimit && <SudoButton type="button" variant="outline"
                    isDisabled={busy || !!selected.length || discard} onClick={addFolder}>Add folder</SudoButton>}
                <SudoButton type="button" variant="outline" isDisabled={busy} onClick={close}>Review later</SudoButton>
            </div>
        </div>
        <section className="cp-panel">
            <h2>Choose what to import</h2>
            <p>Check each quote, date and tag. Selecting a bullet also adds its experience and tags.
                Imported bullets are confirmed and available to the assistant. Unselected suggestions will be discarded.</p>
            {!!skipped && <p className="cp-conflict">{skipped} items skipped because their source or format could not be verified.</p>}
            {!!draft.omitted?.length && <details><summary>Files without suggestions ({draft.omitted.length})</summary>
                {draft.omitted.map((file, i) => <p key={i}>{file}</p>)}</details>}
            <div className="cp-row cp-select">
                <span role="status">{selected.length} selected · {duplicateCount} already saved or repeated</span>
                <button type="button" className="cp-link" disabled={busy || !eligible.length}
                    onClick={() => setSelected(eligible)}>Select all new</button>
                <button type="button" className="cp-link" disabled={busy || !selected.length}
                    onClick={() => setSelected([])}>Clear selection</button>
            </div>
            {(["contact", "experience", "skill"] as const).map(kind =>
                rows.some(r => r.kind === kind) && <fieldset key={kind} disabled={busy}>
                    <legend>{{ contact: "My details", experience: "Experience, projects, education & certifications", skill: "Tag library" }[kind]}</legend>
                    {rows.map((row, i) => row.kind === kind && <label key={i} className="cp-proposal">
                        <input type="checkbox" checked={checked.has(i)} disabled={row.duplicate}
                            onChange={() => toggle(i)}/>
                        <span><Suggestion row={row} file={row.file}/>{row.duplicate && <small>Already saved or repeated</small>}</span>
                    </label>)}
                </fieldset>)}
            <div className="cp-review-footer">
                {error && <div role="alert" className="cp-alert">{error}<button type="button" onClick={reload}>Reload review</button></div>}
                {discard ? <div className="cp-delete">
                    <p>Discard all suggestions in this review? Your saved profile stays unchanged.</p>
                    <SudoButton type="button" variant="ghost" isDisabled={busy} onClick={() => setDiscard(false)}>Keep reviewing</SudoButton>
                    <SudoButton type="button" variant="destructive" isDisabled={busy} onClick={() => submit(true)}>Discard suggestions</SudoButton>
                </div> : <div className="cp-actions">
                    <SudoButton type="button" variant="ghost" className="cp-remove" isDisabled={busy}
                        onClick={() => setDiscard(true)}><Trash2 size={15}/>Discard review</SudoButton>
                    <SudoButton type="button" isDisabled={busy || !selected.length}
                        onClick={() => submit(false)}><Check size={16}/>Confirm &amp; import ({selected.length})</SudoButton>
                </div>}
            </div>
        </section>
    </article>;
}
