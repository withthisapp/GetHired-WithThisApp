/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Index
 */

import type { CareerAPI, CareerChange, CareerFact, CareerProfile, CareerResult, Experience } from "@get-hired/career-profile";
import { confirmedTags, resumeEvidence } from "@get-hired/career-profile/evidence";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { ArrowLeft, BriefcaseBusiness, Check, CircleCheck, FileText, FileUp, FolderSearch, Pencil, Plus, Quote, ScanText, Tags } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ExperienceEditor, FactEditor, labels, sources } from "./editors.tsx";
import { BulletTags, kinds, TagLibrary } from "./tags.tsx";
import { ResumeImport } from "./import.tsx";
import { ProfileAgent } from "./questions.tsx";
import "./career.css";

type View = "facts" | "addExperience" | "editExperience" | "addFact" | "preview" | "library" | CareerFact;
const states = { unconfirmed: "Needs review", confirmed: "Confirmed", disputed: "Disputed", rejected: "Rejected" };
const errors = {
    invalid: "Check the form fields and dates, then try again.",
    duplicateTag: "A name or alias is already in use within this type. Choose a unique name or remove the duplicate alias.",
    conflict: "Another window changed this profile. Copy any unsaved text before reloading.",
    unavailable: "Could not access local career data. Please try again.",
};

function Role({ item }: { item: Experience }) {
    const end = item.end === "present" ? "Present" : item.end;
    const period = item.start && end ? item.start + " – " + end :
        item.start ? "Started " + item.start : end === "Present" ? "Current" : end && "Ended " + end;
    return <div>
        <h2>{item.title}</h2>
        <p>{item.organization}{period && " · " + period}</p>
    </div>;
}

function Preview({ profile, show }: { profile: CareerProfile; show: (id: string) => void }) {
    const [tagId, setTagId] = useState("");
    const options = confirmedTags(profile);
    const { experiences } = resumeEvidence(profile, options.find(t => t.id === tagId));
    return <section className="cp-panel cp-paper">
        <div className="cp-row cp-filter">
            <h2>Experience</h2>
            {options.length > 0 && <label>Filter by tag
                <SudoNativeSelect value={tagId} onChange={e => setTagId(e.currentTarget.value)}>
                    <option value="">All bullets</option>
                    {kinds.map(type => options.some(t => t.type === type) && <optgroup key={type} label={labels[type]}>
                        {options.filter(t => t.type === type).map(t => <option key={t.id} value={t.id}>
                            {t.name}{t.aliases.length ? " · " + t.aliases.join(", ") : ""}
                        </option>)}
                    </optgroup>)}
                </SudoNativeSelect>
            </label>}
        </div>
        {!experiences.length && <p>Confirm a bullet in your profile to include it here.</p>}
        {experiences.map(item => <article key={item.id}>
            <div className="cp-row">
                <Role item={item}/>
                <SudoButton type="button" variant="ghost" size="small" onClick={() => show(item.id)}>Review sources</SudoButton>
            </div>
            <ul>{item.facts.map(f => <li key={f.id}>{f.statement}</li>)}</ul>
        </article>)}
    </section>;
}

function Guide() {
    return <div className="cp-guide">
        <h2>Build your career profile</h2>
        <div><BriefcaseBusiness/><div><strong>Start with one experience</strong><p>Choose a role or project you want to include in your resume.</p></div></div>
        <div><Quote/><div><strong>Write a bullet point</strong><p>Describe what you did and add tags to find it later.</p></div></div>
        <div><CircleCheck/><div><strong>Review each bullet</strong><p>Only confirmed bullets appear in the preview. Source notes stay private.</p></div></div>
    </div>;
}

export function CareerWorkspace({ career, refreshDetails }: { career: CareerAPI; refreshDetails: () => void }) {
    const [asking, setAsking] = useState(false);
    const [importing, setImporting] = useState<"resume" | "folder">();
    const [pending, setPending] = useState(false);
    const [imported, setImported] = useState(false);
    const importButton = useRef<HTMLDivElement>(null);
    function leaveImport() {
        setImporting(undefined);
        requestAnimationFrame(() => importButton.current?.querySelector("button")?.focus());
    }
    useEffect(() => {
        if (importing) return;
        let active = true;
        void career.pendingImport().then(result => {
            if (active && result.ok) setPending(!!result.review);
        }).catch(() => {});
        return () => { active = false; };
    }, [career, importing]);
    const [profile, setProfile] = useState<CareerProfile>();
    const [selected, setSelected] = useState<string>();
    const [view, setView] = useState<View>("facts");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<keyof typeof errors>();

    async function run(change?: CareerChange) {
        if (busy) return;
        setImported(false);
        setBusy(true);
        setError(undefined);
        try {
            const result: CareerResult = change && profile
                ? await career.update({ revision: profile.revision, change })
                : await career.read();
            if (!result.ok) { setError(result.reason); return; }
            setProfile(result.profile);
            if (change?.action === "addExperience") setSelected(result.profile.experiences[0].id);
            setView(view === "library" && change && result.profile.tags.length ? "library" : "facts");
        } catch {
            setError("unavailable");
        } finally {
            setBusy(false);
        }
    }
    useEffect(() => { void run(); }, [career]);

    const failure = error && <div className="cp-alert" role="alert">
        {errors[error]}
        {(!profile || error === "conflict") && <button type="button" onClick={() => run()}>Reload profile</button>}
    </div>;
    if (!profile) return <article className="cp">{failure ?? <p role="status">Opening career profile…</p>}</article>;

    const item = profile.experiences.find(e => e.id === selected) ?? profile.experiences[0];
    const facts = profile.facts.filter(f => f.experienceId === item?.id);
    const preview = view === "preview";
    const library = view === "library";
    const editing = item && view !== "facts" && !preview && !library;
    function show(id: string) {
        setSelected(id);
        setView("facts");
        setError(undefined);
    }
    const controls = { save: run, busy, cancel: item ? () => show(item.id) : undefined };
    return <>
        {importing && <ResumeImport initialFolder={importing === "folder"} career={career} close={leaveImport} finish={next => {
            setProfile(next);
            setSelected(next.experiences[0]?.id);
            setView("facts");
            setError(undefined);
            refreshDetails();
            setImported(true);
            leaveImport();
        }}/>}
        <article hidden={!!importing} className="cp" aria-busy={busy}>
        <div className="cp-row cp-heading">
            <div>
                <h1>{preview ? "Resume preview" : library ? "Tag library" : "Career profile"}</h1>
                <p>{preview ? "Your confirmed bullets, in your own words." : library
                    ? "Manage names, aliases and types across all experiences."
                    : "Tag your bullet points to find relevant experience later."}</p>
            </div>
            {(preview || library) ? <SudoButton type="button" variant="outline" isDisabled={busy}
                onClick={() => { setView("facts"); setError(undefined); }}><ArrowLeft size={16}/>Back to profile</SudoButton> :
                !editing && !asking && <div className="cp-row cp-tools" ref={importButton}>
                    <SudoButton type="button" variant="outline" isDisabled={busy}
                        onClick={() => { setImported(false); setImporting("resume"); }}><FileUp size={16}/>{pending ? "Review import" : "Import resume"}</SudoButton>
                    <SudoButton type="button" variant="outline" isDisabled={busy}
                        onClick={() => { setImported(false); setImporting("folder"); }}><FolderSearch size={16}/>Explore folder</SudoButton>
                    {profile.tags.length > 0 && <SudoButton type="button" variant="outline" isDisabled={busy}
                        onClick={() => setView("library")}><Tags size={16}/>Tag library</SudoButton>}
                    {item && <SudoButton type="button" variant="outline" isDisabled={busy}
                        onClick={() => setView("preview")}><FileText size={16}/>Resume preview</SudoButton>}
                </div>}
        </div>
        {failure}
        {imported && view === "facts" && <div role="status" className="cp-imported">
            <Check size={16}/>Selected items saved. Contact details are available in Assistant → My details.
        </div>}
        {view === "facts" && !importing && <ProfileAgent profile={profile} career={career} open={asking}
            toggle={value => { setAsking(value); setError(undefined); setImported(false); }}
            confirm={run} busy={busy}/>}
        <div hidden={asking}>
        {library ? <TagLibrary key={profile.revision} library={profile.tags} save={run} busy={busy} cancel={() => setError(undefined)}/> :
            preview ? <Preview profile={profile} show={show}/> :
            <div className={item ? "cp-grid" : "cp-grid cp-first"}>
                {!item ? <Guide/> : <div className="cp-list">
                    <div className="cp-row">
                        <h2>Experience</h2>
                        <button type="button" className="cp-link" disabled={busy || editing}
                            onClick={() => setView("addExperience")}><Plus size={15}/>Add experience</button>
                    </div>
                    {profile.experiences.map(entry => <button type="button" key={entry.id} className="cp-choice"
                        aria-current={entry.id === item.id && view !== "addExperience" ? "true" : undefined}
                        disabled={busy || editing} onClick={() => show(entry.id)}>
                        <BriefcaseBusiness size={17}/><span><strong>{entry.title}</strong>{entry.organization}</span>
                    </button>)}
                </div>}
                <section className="cp-panel">
                    {!item || view === "addExperience" || view === "editExperience"
                        ? <ExperienceEditor {...controls} item={view === "editExperience" ? item : undefined}/> :
                        view === "addFact" || typeof view === "object"
                            ? <FactEditor {...controls} library={profile.tags} owner={item} item={typeof view === "object" ? view : undefined}/> :
                        <>
                            <div className="cp-row cp-title">
                                <Role item={item}/>
                                <SudoButton type="button" variant="ghost" size="small" isDisabled={busy}
                                    onClick={() => setView("editExperience")}><Pencil size={14}/>Edit experience</SudoButton>
                            </div>
                            <div className="cp-row cp-count">
                                <span role="status">{facts.filter(f => f.status === "confirmed").length} of {facts.length} confirmed</span>
                                <SudoButton type="button" isDisabled={busy} onClick={() => setView("addFact")}><Plus size={16}/>Add bullet</SudoButton>
                            </div>
                            {!facts.length && <div className="cp-empty">
                                <ScanText size={32}/>
                                <h2>What did you work on?</h2>
                                <p>Add your first bullet point for this experience.</p>
                            </div>}
                            <ul className="cp-bullets">{facts.map(fact => <li className="cp-fact" key={fact.id}>
                                <div className="cp-row">
                                    <p className="cp-statement">{fact.statement}</p>
                                    <button type="button" className="cp-link" disabled={busy} onClick={() => setView(fact)}>
                                        <Pencil size={14}/>Edit bullet
                                    </button>
                                </div>
                                <BulletTags {...controls} library={profile.tags} fact={fact}/>
                                <p>{sources[fact.source.type]}{fact.source.reference && " · " + fact.source.reference}</p>
                                <div className="cp-row cp-review">
                                    <div data-status={fact.status}>
                                        <SudoNativeSelect aria-label="Review status" value={fact.status} disabled={busy}
                                            onChange={e => run({ action: "reviewFact", id: fact.id,
                                                status: e.currentTarget.value as CareerFact["status"] })}>
                                            {Object.entries(states).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
                                        </SudoNativeSelect>
                                    </div>
                                    {fact.confirmedAt && <span>Confirmed {new Date(fact.confirmedAt).toLocaleDateString()}</span>}
                                    {fact.status === "unconfirmed" && <SudoButton type="button" variant="outline" size="small" isDisabled={busy}
                                        onClick={() => run({ action: "reviewFact", id: fact.id, status: "confirmed" })}>
                                        <Check size={15}/>Confirm bullet
                                    </SudoButton>}
                                </div>
                            </li>)}</ul>
                        </>}
                </section>
            </div>}
        </div>
        </article>
    </>;
}
