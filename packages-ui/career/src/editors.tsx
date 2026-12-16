/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Editors
 */

import type { CareerChange, CareerFact, CareerTag, Experience } from "@get-hired/career-profile";
import { nameLimit, names, tagLimit, tagTypes } from "@get-hired/career-tags";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { Trash2 } from "lucide-react";
import { useState } from "react";

export type Controls = {
    save: (change: CareerChange) => void;
    cancel?: () => void;
    busy: boolean;
};

export const sources = {
    personal: "My recollection",
    resume: "Existing resume",
    document: "Document",
    conversation: "Conversation",
};

export const labels = { technology: "Technology", skill: "Skill", competency: "Competency", unclassified: "Unclassified" };
const examples = { technology: "Redis, PostgreSQL", skill: "Performance optimization", competency: "Teamwork" };

export function Actions({ label, cancel, save, busy, remove }: Controls & { label: string; remove?: CareerChange }) {
    const [deleting, setDeleting] = useState(false);
    if (deleting && remove) return <div className="cp-delete">
        <p role="alert">{remove.action === "deleteExperience"
            ? "Delete this experience and all its bullets? This cannot be undone."
            : remove.action === "deleteTag" ? "Remove this tag and its aliases from every bullet? This cannot be undone."
            : "Delete this bullet? This cannot be undone."}</p>
        <SudoButton type="button" variant="ghost" onClick={() => setDeleting(false)}>Keep</SudoButton>
        <SudoButton type="button" variant="destructive" isDisabled={busy} onClick={() => save(remove)}>Delete permanently</SudoButton>
    </div>;
    return <div className="cp-actions">
        {remove && <SudoButton type="button" variant="ghost" className="cp-remove" isDisabled={busy}
            onClick={() => setDeleting(true)}><Trash2 size={15}/>Delete</SudoButton>}
        {cancel && <SudoButton type="button" variant="ghost" isDisabled={busy} onClick={cancel}>Cancel</SudoButton>}
        <SudoButton type="submit" isDisabled={busy}>{label}</SudoButton>
    </div>;
}

export function ExperienceEditor({ item, reviewAnswer, ...controls }: Controls & { item?: Experience; reviewAnswer?: boolean }) {
    const [current, setCurrent] = useState(item?.end === "present");
    const [start, setStart] = useState(item?.start ?? "");
    return <form className="cp-editor" autoComplete="off" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const fields = {
            title: String(data.get("title")), organization: String(data.get("organization")),
            start, end: current ? "present" : String(data.get("end")),
        };
        controls.save(item ? { action: "editExperience", id: item.id, fields } : { action: "addExperience", fields });
    }}>
        <h2>{item ? "Edit experience" : "Add experience"}</h2>
        <label>Role or project
            <input name="title" required maxLength={150} pattern=".*\S.*" defaultValue={item?.title} placeholder="e.g. Software engineer"/>
        </label>
        <label>Organization
            <input name="organization" required maxLength={150} pattern=".*\S.*" defaultValue={item?.organization} placeholder="Company, school or independent"/>
        </label>
        <div className="cp-fields">
            <label>Start month (optional)
                <input type="month" name="start" min="1000-01" max="9999-12" value={start} onChange={e => setStart(e.target.value)}/>
            </label>
            <label>End month (optional)
                <input type="month" name="end" min={start || "1000-01"} max="9999-12" disabled={current}
                    defaultValue={item?.end === "present" ? "" : item?.end}/>
            </label>
        </div>
        <label className="cp-check">
            <input type="checkbox" checked={current} onChange={e => setCurrent(e.target.checked)}/>I still work here or on this project
        </label>
        {item && <p>Changes to this experience require its confirmed bullets to be reviewed again.</p>}
        <Actions {...controls} label={reviewAnswer ? "Review answer" : item ? "Save changes" : "Save experience"}
            remove={!reviewAnswer && item ? { action: "deleteExperience", id: item.id } : undefined}/>
    </form>;
}

export function FactEditor({ item, owner, library, ...controls }: Controls & { item?: CareerFact; owner: Experience; library: CareerTag[] }) {
    const [source, setSource] = useState(item?.source.type ?? "personal");
    const associated = library.filter(t => item?.tags.some(link => link.tagId === t.id && link.status === "accepted"));
    const [values, setValues] = useState(() => Object.fromEntries(tagTypes.map(type =>
        [type, associated.filter(t => t.type === type).map(t => t.name).join(", ")])));
    const tags = tagTypes.flatMap(type => names(values[type]).map(name => ({ type, name })));
    const tooLong = tags.find(t => t.name.length > nameLimit);
    const problem = tags.length > tagLimit ? `Use up to ${tagLimit} tags.` :
        tooLong ? `Use up to ${nameLimit} characters per tag.` : "";
    return <form className="cp-editor" autoComplete="off" onSubmit={event => {
        event.preventDefault();
        if (problem) {
            event.currentTarget.querySelector<HTMLInputElement>("#cp-" + (tooLong?.type ?? "technology"))?.focus();
            return;
        }
        const data = new FormData(event.currentTarget);
        const fields = { statement: String(data.get("statement")), tags,
            source: { type: source, reference: String(data.get("reference")) } };
        controls.save(item ? { action: "editFact", id: item.id, fields } :
            { action: "addFact", experienceId: owner.id, fields });
    }}>
        <div>
            <h2>{item ? "Edit bullet" : "Add bullet"}</h2>
            <p>{owner.title} · {owner.organization}</p>
        </div>
        <div className="cp-field">
            <label htmlFor="cp-statement">Bullet point</label>
            <textarea id="cp-statement" name="statement" required rows={3} maxLength={1500} defaultValue={item?.statement}
                placeholder="Describe one thing you did in your own words."
                onChange={e => e.currentTarget.setCustomValidity(e.target.value.trim() ? "" : "Enter a bullet point.")}/>
        </div>
        <fieldset className="cp-tag-fields">
            <legend>Tags (optional)</legend>
            <small id="cp-tags-help">Separate tags with commas. Existing names and aliases link to your tag library.</small>
            {tagTypes.map(type => <label key={type} data-kind={type}>
                <span>{labels[type]}</span>
                <input id={"cp-" + type} list={"cp-options-" + type} placeholder={examples[type]}
                    value={values[type]} onChange={e => setValues({ ...values, [type]: e.target.value })}
                    onPaste={event => {
                        const text = event.clipboardData.getData("text");
                        if (!/[\r\n]/.test(text)) return;
                        event.preventDefault();
                        const input = event.currentTarget;
                        input.setRangeText(text.replace(/[\r\n]+/g, ", "), input.selectionStart!, input.selectionEnd!, "end");
                        setValues({ ...values, [type]: input.value });
                    }}
                    aria-describedby={problem ? "cp-tags-error" : "cp-tags-help"} aria-invalid={!!problem}/>
                <datalist id={"cp-options-" + type}>
                    {library.filter(t => t.type === type).map(t => <option key={t.id} value={t.name}/>)}
                </datalist>
            </label>)}
            {problem && <small id="cp-tags-error" className="cp-error" role="alert">{problem}</small>}
            {associated.some(t => t.type === "unclassified") &&
                <small>Unclassified tags stay attached. Assign their types in the tag library.</small>}
        </fieldset>
        <div className="cp-fields">
            <div className="cp-field">
                <label htmlFor="cp-source">Source</label>
                <SudoNativeSelect id="cp-source" value={source} onChange={e => setSource(e.currentTarget.value as CareerFact["source"]["type"])}>
                    {Object.entries(sources).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </SudoNativeSelect>
            </div>
            <label>Source reference{source === "personal" ? " (optional)" : ""}
                <input name="reference" maxLength={500} required={source !== "personal"} pattern=".*\S.*"
                    placeholder="Private note or page number" defaultValue={item?.source.reference}/>
            </label>
        </div>
        <p>{item ? "Changing the text or source requires a new review. Editing tags keeps your review." :
            "Confirm this bullet after saving to include it in your resume preview."}</p>
        <Actions {...controls} label={item ? "Save changes" : "Save bullet"}
            remove={item && { action: "deleteFact", id: item.id }}/>
    </form>;
}
