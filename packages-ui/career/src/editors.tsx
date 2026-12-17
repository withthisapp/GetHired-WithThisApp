/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Editors
 */

import { entryKinds, entryLabels, type EntryKind } from "@get-hired/career-profile";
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

export function ExperienceEditor({ item, entries, initialKind, hasBullets, reviewAnswer, ...controls }: Controls & {
    item?: Experience; entries: Experience[]; initialKind?: EntryKind; hasBullets: boolean; reviewAnswer?: boolean;
}) {
    const [kind, setKind] = useState<EntryKind>(item?.kind ?? initialKind ?? "work");
    const [current, setCurrent] = useState(item?.end === "present");
    const [start, setStart] = useState(item?.start ?? "");
    const project = kind === "project";
    const school = kind === "education";
    const certificate = kind === "certification";
    const linked = !!item && entries.some(e => e.workId === item.id);
    const work = entries.filter(e => e.kind === "work" && e.id !== item?.id);
    return <form className="cp-editor" autoComplete="off" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (key: string) => String(data.get(key) ?? "").trim();
        const fields: Omit<Experience, "id"> = {
            kind, title: value("title"), organization: value("organization") || null,
            start, end: current && !certificate ? "present" : value("end"),
            ...(item?.sourceId && { sourceId: item.sourceId }),
        };
        for (const key of ["location", "summary", "url", "role", "workId", "area", "score"] as const) {
            if (value(key)) fields[key] = value(key);
        }
        if (value("keywords")) fields.keywords = names(value("keywords"));
        if (value("courses")) fields.courses = value("courses").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        controls.save(item ? { action: "editExperience", id: item.id, fields } : { action: "addExperience", fields });
    }}>
        <h2>{item ? "Edit experience" : "Add experience"}</h2>
        <label>Section
            <SudoNativeSelect disabled={linked} value={kind} onChange={e => setKind(e.currentTarget.value as EntryKind)}>
                {entryKinds.map(k => <option key={k} value={k} disabled={hasBullets && (k === "education" || k === "certification")}>{entryLabels[k]}</option>)}
            </SudoNativeSelect>
        </label>
        {linked && <small>Unlink related projects before changing this section.</small>}
        {hasBullets && <small>Only work and projects support bullets.</small>}
        <label>{project ? "Project name" : school ? "Degree" : certificate ? "Certificate name" : "Job title"}
            <input name="title" required maxLength={150} pattern=".*\S.*" defaultValue={item?.title}/>
        </label>
        <label>{school ? "School" : certificate ? "Issuer" : project ? "Organization (optional for independent projects)" : "Organization"}
            <input name="organization" required={!project} maxLength={150} pattern=".*\S.*" defaultValue={item?.organization ?? ""}/>
        </label>
        {(kind === "work" || school) && <label>Location<input name="location" maxLength={150} defaultValue={item?.location}/></label>}
        {project && <>
            <label>Project role<input name="role" maxLength={150} defaultValue={item?.role}/></label>
            {!!work.length && <label>Related work experience
                <SudoNativeSelect name="workId" defaultValue={item?.workId ?? ""}>
                    <option value="">None</option>
                    {work.map(e => <option key={e.id} value={e.id}>{e.organization} · {e.title}</option>)}
                </SudoNativeSelect>
            </label>}
            <label>Technologies<input name="keywords" defaultValue={item?.keywords?.join(", ")}/></label>
        </>}
        {school && <>
            <label>Field of study<input name="area" maxLength={150} defaultValue={item?.area}/></label>
            <label>GPA or score<input name="score" maxLength={150} defaultValue={item?.score}/></label>
            <label>Courses (one per line)<textarea name="courses" defaultValue={item?.courses?.join("\n")}/></label>
        </>}
        {(project || certificate) && <label>URL<input name="url" type="url" pattern="https?://.+" maxLength={1000} defaultValue={item?.url}/></label>}
        {(project || kind === "work") && <label>Summary<textarea name="summary" maxLength={2000} defaultValue={item?.summary}/></label>}
        <div className="cp-fields">
            <label>{certificate ? "Issue month (optional)" : "Start month (optional)"}
                <input type="month" name="start" min="1000-01" max="9999-12" value={start} onChange={e => setStart(e.target.value)}/>
            </label>
            <label>End month (optional)
                <input type="month" name="end" min={start || "1000-01"} max="9999-12" disabled={current && !certificate}
                    defaultValue={item?.end === "present" ? "" : item?.end}/>
            </label>
        </div>
        {!certificate && <label className="cp-check">
            <input type="checkbox" checked={current} onChange={e => setCurrent(e.target.checked)}/>Current
        </label>}
        {hasBullets && <p>Changes to this experience require its confirmed bullets to be reviewed again.</p>}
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
        const fields = { statement: String(data.get("statement")), tags, ...(data.has("alternate") ? { alternate: true } : item?.alternate ? { alternate: false } : {}),
            source: { type: source, reference: String(data.get("reference")) } };
        controls.save(item ? { action: "editFact", id: item.id, fields } :
            { action: "addFact", experienceId: owner.id, fields });
    }}>
        <div>
            <h2>{item ? "Edit bullet" : "Add bullet"}</h2>
            <p>{owner.title} · {owner.organization ?? "Independent project"}</p>
        </div>
        <div className="cp-field">
            <label htmlFor="cp-statement">Bullet point</label>
            <textarea id="cp-statement" name="statement" required rows={3} maxLength={1500} defaultValue={item?.statement}
                placeholder="Describe one thing you did in your own words."
                onChange={e => e.currentTarget.setCustomValidity(e.target.value.trim() ? "" : "Enter a bullet point.")}/>
        </div>
        <label className="cp-check"><input type="checkbox" name="alternate" defaultChecked={item?.alternate}/>Optional highlight · use for tailored versions only</label>
        <fieldset className="cp-tag-fields">
            <legend>Tags (optional)</legend>
            <small id="cp-tags-help">Separate tags with commas. Commas inside parentheses stay in the same tag.</small>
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
                <small>Unclassified tags stay attached. Assign their types in Skills.</small>}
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
            "Confirm this bullet after saving to use it in resumes and answers."}</p>
        <Actions {...controls} label={item ? "Save changes" : "Save bullet"}
            remove={item && { action: "deleteFact", id: item.id }}/>
    </form>;
}
