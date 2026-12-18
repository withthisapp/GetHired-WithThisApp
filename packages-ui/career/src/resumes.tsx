/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Resumes
 */

import { contacts, entryLabels, type CareerAPI, type CareerProfile, type Contact, type Details } from "@get-hired/career-profile";
import { confirmed } from "@get-hired/career-profile/evidence";
import { classic, newVersion, refreshVersion, sectionNames, withTemplate, type Design, type Preferences, type ResumeVersion } from "@get-hired/career-profile/resume";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowDown, ArrowLeft, ArrowUp } from "lucide-react";
import { Preview } from "./preview.tsx";
import { useEffect, useState } from "react";
import "./resumes.css";

function Pick({ id, text, selected, change, peers = selected }: {
    id: string; text: string; selected: string[]; change: (ids: string[]) => void; peers?: string[];
}) {
    const checked = selected.includes(id);
    const order = selected.filter(s => peers.includes(s));
    function move(delta: number) {
        const copy = [...selected];
        const a = copy.indexOf(id);
        const b = copy.indexOf(order[order.indexOf(id) + delta]);
        [copy[a], copy[b]] = [copy[b], copy[a]];
        change(copy);
    }
    return <div className="rv-pick">
        <label><input type="checkbox" checked={checked}
            onChange={() => change(checked ? selected.filter(k => k !== id) : [...selected, id])} />{text}</label>
        {checked && order.length > 1 && <>
            <button type="button" aria-label={"Move up " + text} disabled={order[0] === id} onClick={() => move(-1)}><ArrowUp size={14} /></button>
            <button type="button" aria-label={"Move down " + text} disabled={order.at(-1) === id} onClick={() => move(1)}><ArrowDown size={14} /></button>
        </>}
    </div>;
}

function ordered<T extends { id: string }>(items: T[], selected: string[]) {
    const rank = (id: string) => selected.includes(id) ? selected.indexOf(id) : Infinity;
    return [...items].sort((a, b) => rank(a.id) - rank(b.id));
}

function Appearance({ value, apply }: { value: Design; apply: (design: Design) => void }) {
    function update(patch: Partial<Design>) { apply({ ...value, ...patch }); }
    function select(key: "font" | "dates" | "paper" | "density", label: string, options: string[]) {
        return <label>{label}<select value={value[key]} onChange={e => update({ [key]: e.target.value })}>
            {options.map(option => <option key={option}>{option}</option>)}
        </select></label>;
    }
    return <div className="cp-editor rv-design">
        <div className="rv-templates" role="group" aria-label="Template">
            {(["Classic", "Modern", "Compact"] as const).map(t =>
                <button type="button" key={t} aria-pressed={value.template === t} onClick={() => apply(withTemplate(value, t))}><span aria-hidden="true">Aa</span>{t}</button>)}
        </div>
        <div className="rv-pair">
            {select("paper", "Paper", ["Letter", "A4"])}
            {select("dates", "Dates", ["Short", "Numeric", "Long"])}
        </div>
        {select("font", "Font", ["Times New Roman", "Georgia", "Arial", "Helvetica"])}
        <div className="rv-pair">
            <label>Font size · {value.size} pt<input type="range" min="9" max="13" step="0.5" value={value.size}
                onChange={e => update({ size: +e.target.value })} /></label>
            <label>Margins · {value.margin} in<input type="range" min="0.3" max="1" step="0.05" value={value.margin}
                onChange={e => update({ margin: +e.target.value })} /></label>
        </div>
        {select("density", "Density", ["Roomy", "Standard", "Tight"])}
        <label className="cp-check"><input type="checkbox" checked={value.auto}
            onChange={e => update({ auto: e.target.checked })} />Optimize layout automatically</label>
        <small>Reduce spacing, margins and type size only as needed. The preview shows the applied settings.</small>
        <h2>Section order</h2>
        <div>{value.order.map((key, i) => <div className="rv-pick" key={key}>
            <span>{sectionNames[key]}</span>
            {[-1, 1].map(step => <button key={step} type="button" disabled={!value.order[i + step]}
                aria-label={(step < 0 ? "Move up " : "Move down ") + sectionNames[key]} onClick={() => {
                    const order = [...value.order];
                    [order[i], order[i + step]] = [order[i + step], order[i]];
                    update({ order });
                }}>{step < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}</button>)}
        </div>)}</div>
    </div>;
}

export default function Resumes({ career, preferences, savePreferences, profile, details, active, close, initial }: {
    savePreferences(next: Preferences): Promise<boolean>;
    career: CareerAPI; preferences: Preferences; profile: CareerProfile; details?: Details | null; active: boolean; close: () => void; initial?: ResumeVersion;
}) {
    const [defaults, setDefaults] = useState(preferences);
    const [lastDraft, setLastDraft] = useState(initial);
    const [versions, setVersions] = useState<ResumeVersion[]>([]);
    const [v, set] = useState(() => initial ? refreshVersion(initial, profile) : newVersion(profile, preferences));
    const [notice, notify] = useState(initial ? "Tailored draft · review before saving." : "");
    const [dirty, mark] = useState(!!initial);
    const [busy, lock] = useState(false);
    const [confirm, ask] = useState<"delete" | "close" | ResumeVersion>();
    useEffect(() => { void career.versions().then(setVersions).catch(() => notify("Could not load saved versions.")); }, [career]);
    function change(patch: Partial<ResumeVersion>) {
        const next = { ...v, ...patch };
        if (next.rewrites) next.rewrites = next.rewrites.filter(x => next.highlights.includes(x.id));
        set(next);
        notify("");
        mark(true);
        ask(undefined);
    }
    function load(next: ResumeVersion) {
        set(refreshVersion(next, profile));
        const tailored = next.version === 0 && next === initial;
        mark(tailored);
        notify(next.revision !== profile.revision ? "Profile changed. Review the current selection before saving or exporting." :
            tailored ? "Tailored draft · review before saving." : "");
        ask(undefined);
    }
    if (defaults !== preferences) {
        setDefaults(preferences);
        if (!dirty && !v.version) set(newVersion(profile, preferences));
    }
    if (v.revision !== profile.revision) {
        set(!dirty && !v.version ? newVersion(profile, preferences) : refreshVersion(v, profile));
        notify("Profile changed. Review the current selection before saving or exporting.");
        ask(undefined);
    }
    // Job analysis can open a second draft while this editor is still mounted.
    if (initial && initial !== lastDraft) {
        setLastDraft(initial);
        if (dirty) ask(initial);
        else load(initial);
    }
    async function save(copy: boolean) {
        lock(true);
        try {
            const saved = await career.saveVersion(copy ?
                { ...v, id: crypto.randomUUID(), name: v.name.slice(0, 112) + " (copy)", version: 0 } : v);
            if (!saved) throw new Error();
            setVersions([saved, ...versions.filter(item => item.id !== saved.id)]);
            load(saved);
            notify("Saved on this device.");
        } catch { notify("Could not save. Reopen Resumes to check for changes."); }
        finally { lock(false); }
    }
    async function proceed() {
        if (confirm === "close") return close();
        if (confirm !== "delete") { if (confirm) load(confirm); return; }
        lock(true);
        try {
            if (!await career.removeVersion(v.id, v.version)) throw new Error();
            setVersions(versions.filter(item => item.id !== v.id));
            load(newVersion(profile, preferences));
        } catch { notify("Could not delete this version."); }
        finally { lock(false); ask(undefined); }
    }
    const [tab, setTab] = useState("Content");
    const design = v.design ?? classic;
    const facts = profile.facts.filter(confirmed);
    const wording = new Map(v.rewrites?.map(edit => [edit.id, edit.text]));
    return <article className="cp rv">
        <div className="rv-top">
            <h1>Resumes</h1>
            <div className="rv-controls cp-editor">
                <label>Saved version<select disabled={busy} value={v.version ? v.id : ""} onChange={e => {
                    const next = versions.find(item => item.id === e.target.value) ?? newVersion(profile, preferences);
                    if (dirty) ask(next); else load(next);
                }}><option value="">New resume</option>{versions.map(item =>
                    <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label>Version name<input value={v.name} disabled={busy} maxLength={120} onChange={e => change({ name: e.target.value })} /></label>
                <label>Page limit<select value={v.pages} disabled={busy} onChange={e => change({ pages: e.target.value === "auto" ? "auto" : e.target.value === "1" ? 1 : 2 })}>
                    <option value="auto">Auto</option><option value="1">One page</option><option value="2">Two pages</option>
                </select></label>
            </div>
            <div className="rv-actions">
                <SudoButton type="button" isDisabled={!v.name.trim() || busy} onClick={() => save(false)}>Save version</SudoButton>
                {!!v.version && <><button type="button" className="cp-link" disabled={busy} onClick={() => save(true)}>Save a copy</button>
                    <button type="button" className="cp-link" disabled={busy} onClick={() => ask("delete")}>Delete version</button></>}
            </div>
        </div>
        <div className="rv-note cp-row">
            <button type="button" className="cp-link" disabled={busy} onClick={() => dirty ? ask("close") : close()}>
                <ArrowLeft size={14} />Back to profile</button>
            {v.pages === preferences.pages ? <small>Default page limit</small> :
                <button className="cp-link" type="button" disabled={busy} onClick={async () => {
                    lock(true);
                    const saved = await savePreferences({ ...preferences, pages: v.pages }).catch(() => false);
                    notify(saved ? "Page limit saved for new resumes and job analyses." : "Could not save the default page limit.");
                    lock(false);
                }}>Make {v.pages === "auto" ? "Auto" : v.pages === 1 ? "one page" : "two pages"} the default</button>}
            <small role="status">{notice || (dirty ? "Unsaved changes" : v.version ? "Saved on this device." : "New resume")}</small>
            {confirm && <div role="alert" className="cp-actions">
                {confirm === "delete" ? "Delete this version?" : "Discard unsaved changes?"}
                <button className="cp-link" disabled={busy} onClick={() => ask(undefined)}>Cancel</button>
                <button className="cp-link" disabled={busy} onClick={proceed}>{confirm === "delete" ? "Delete" : "Discard"}</button>
            </div>}
        </div>
        <div className="rv-layout">
            <fieldset disabled={busy} className="cp-panel rv-list">
                <div className="rv-tabs">{["Content", "Design"].map(t =>
                    <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
                {tab === "Design" && <Appearance value={design} apply={design => change({ design })} />}
                <div hidden={tab !== "Content"} className="rv-content">
                    <p>Only confirmed highlights are available. Use arrows to change their order.</p>
                    <button className="cp-link" type="button" onClick={() => change({ entries: [], skills: [], highlights: [] })}>Clear content</button>
                    <button className="cp-link" type="button" onClick={() => {
                        const defaults = newVersion(profile, preferences);
                        change({ entries: defaults.entries, highlights: defaults.highlights, skills: defaults.skills });
                    }}>Restore defaults</button>
                    {!!v.rewrites?.length && <button className="cp-link" type="button"
                        onClick={() => change({ rewrites: [] })}>Restore original wording</button>}
                    <div className="rv-pick"><label><input type="checkbox" checked={!!v.showSummaries}
                        onChange={e => change({ showSummaries: e.target.checked })} />Include summaries</label></div>
                    <div className="rv-pick"><label><input type="checkbox" checked={!!v.showCourses}
                        onChange={e => change({ showCourses: e.target.checked })} />Include coursework</label></div>
                    <details><summary>Contact details</summary><small>Only checked fields from My details appear.</small>
                        {ordered((Object.keys(contacts) as Contact[]).map(id => ({ id })), v.header).map(({ id }) =>
                            <Pick key={id} id={id} text={contacts[id]} selected={v.header} change={header => change({ header: header as Contact[] })} />)}
                    </details>
                    {design.order.map(kind => {
                        if (kind === "skills") return <details key={kind}><summary>Technical skills · {v.skills.length}</summary>
                            {ordered(profile.tags.filter(t => t.type !== "unclassified"), v.skills).map(t =>
                                <Pick key={t.id} id={t.id} text={t.name} selected={v.skills} change={skills => change({ skills })} />)}
                        </details>;
                        const entries = ordered(profile.experiences.filter(e => e.kind === kind), v.entries);
                        return !!entries.length && <details key={kind} open={kind === "work"}>
                            <summary>{entryLabels[kind]} · {entries.filter(e => v.entries.includes(e.id)).length} / {entries.length}</summary>
                            {entries.map(e => {
                                const bullets = ordered(facts.filter(f => f.experienceId === e.id), v.highlights);
                                const enabled = v.entries.includes(e.id);
                                return <div key={e.id} className="rv-entry">
                                    <Pick id={e.id} text={[e.title, e.organization].filter(Boolean).join(" · ")} selected={v.entries}
                                        peers={entries.map(x => x.id)} change={entries => change({
                                            entries,
                                            highlights: enabled ? v.highlights.filter(id => !bullets.some(b => b.id === id)) :
                                                [...v.highlights, ...bullets.map(f => f.id)]
                                        })} />
                                    {enabled && !!bullets.length && <details><summary>{bullets.filter(f => v.highlights.includes(f.id)).length} highlights selected</summary>
                                        {bullets.map(f => <Pick key={f.id} text={(f.starred ? "★ " : "") +
                                            (wording.has(f.id) ? "Edited · " + wording.get(f.id) : f.statement)}
                                            id={f.id} selected={v.highlights} peers={bullets.map(x => x.id)} change={highlights => change({ highlights })} />)}
                                    </details>}
                                </div>;
                            })}
                        </details>;
                    })}
                </div>
            </fieldset>
            {active && <Preview career={career} version={v} profile={profile} details={details} change={change} />}
        </div>
    </article>;
}
