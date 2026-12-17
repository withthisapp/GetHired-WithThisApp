/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Index
 */

import { entryLabels, hasHighlights, type CareerAPI, type CareerChange, type CareerFact,
    type CareerProfile, type CareerResult, type EntryKind } from "@get-hired/career-profile";
import { defaults as defaultPreferences, type Preferences, type ResumeVersion } from "@get-hired/career-profile/resume";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, ArrowRight, Check, FileUp, FolderSearch, Pencil, Plus } from "lucide-react";
import { lazy, startTransition, Suspense, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExperienceEditor, FactEditor } from "./editors.tsx";
import { Highlights, Preview, Role } from "./highlights.tsx";
import { DetailsEditor, PersonalInfo, Sections, sections } from "./overview.tsx";
import { ProfileAgent } from "./questions.tsx";
import { ApplicationPreferences } from "./answers.tsx";
import type { ContactInfo, SavedAnswers } from "./state.ts";
import { ResumePreferences } from "./preferences.tsx";
import { TagLibrary } from "./tags.tsx";
import "./career.css";

const Resumes = lazy(() => import("./resumes.tsx"));
const ResumeImport = lazy(() => import("./import.tsx"));

type View = "home" | "facts" | "addExperience" | "editExperience" | "addFact" | "preview" | "library" | "details" | CareerFact;
const errors = {
    invalid: "Check the form fields and dates, then try again.",
    duplicateTag: "A name or alias is already in use within this type. Choose a unique name or remove the duplicate alias.",
    conflict: "This profile changed elsewhere. Copy any unsaved text before reloading.",
    unavailable: "Could not access local career data. Please try again.",
};

export default function CareerWorkspace({ career, chatProfile, answers, contactInfo, tailored, resumes, editorOpen, closeEditor }: {
    chatProfile?: CareerProfile; answers: SavedAnswers; career: CareerAPI; contactInfo: ContactInfo; tailored?: ResumeVersion;
    resumes: boolean; editorOpen: boolean; closeEditor: () => void;
}) {
    const [preferences, setPreferences] = useState<Preferences>();
    useEffect(() => { void career.preferences().then(setPreferences).catch(() => setPreferences(defaultPreferences)); }, [career]);
    const [asking, setAsking] = useState(false);
    const [importing, setImporting] = useState<"resume" | "folder">();
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState("");
    const importButton = useRef<HTMLButtonElement | null>(null);
    function openImport(button: HTMLButtonElement, mode: "folder" | "resume") {
        importButton.current = button;
        setMessage("");
        startTransition(() => setImporting(mode));
    }
    function leaveImport() {
        setImporting(undefined);
        requestAnimationFrame(() => importButton.current?.focus());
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
    const [savedFact, setSavedFact] = useState<string>();
    const [kind, setKind] = useState<EntryKind>("work");
    const [filter, setFilter] = useState("");
    const [view, setView] = useState<View>("home");
    const heading = useRef<HTMLHeadingElement>(null);
    const detail = useRef<HTMLElement>(null);
    const list = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (view !== "home" && view !== "facts") heading.current?.focus();
        if (detail.current) detail.current.scrollTop = 0;
        if (view !== "facts") return;
        if (savedFact) detail.current?.querySelector('[data-fact="' + savedFact + '"]')?.scrollIntoView({ block: "nearest" });
        list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
        if (detail.current && detail.current.getBoundingClientRect().top > window.innerHeight - 130) {
            detail.current.scrollIntoView({ block: "start" });
        }
    }, [view, selected, kind, savedFact]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<keyof typeof errors>();

    async function run(change?: CareerChange) {
        if (busy) return;
        setMessage("");
        setBusy(true);
        setError(undefined);
        try {
            const result: CareerResult = change && profile
                ? await career.update({ revision: profile.revision, change })
                : await career.read();
            if (!result.ok) { setError(result.reason); return; }
            setProfile(result.profile);
            if (!change) { setAsking(false); setView("home"); }
            else if (change.action === "addExperience" || change.action === "editExperience") {
                const item = change.action === "addExperience" ? result.profile.experiences[0] :
                    result.profile.experiences.find(e => e.id === change.id)!;
                if (!asking) show(item.kind, item.id);
            } else if (change.action === "deleteExperience") {
                const next = result.profile.experiences.find(e => e.kind === kind);
                if (next) show(kind, next.id);
                else home();
            } else if (view !== "library" && !asking) {
                if (change.action === "editFact") setSavedFact(change.id);
                if (change.action === "addFact") setSavedFact(result.profile.facts.at(-1)?.id);
                setView("facts");
            }
        } catch {
            setError("unavailable");
        } finally {
            setBusy(false);
        }
    }
    useEffect(() => { void run(); }, [career]);
    useEffect(() => {
        if (!chatProfile || !profile || chatProfile.revision <= profile.revision) return;
        // Keep an open editor pinned to its original revision until its draft is resolved.
        if (asking || importing || view === "editExperience" || typeof view === "object") {
            setError("conflict");
            return;
        }
        setProfile(chatProfile);
        setError(undefined);
    }, [chatProfile, profile, asking, importing, view]);
    const failure = error && <div className="cp-alert" role="alert">
        {errors[error]}
        {(!profile || error === "conflict") && <button type="button" onClick={() => run()}>Reload profile</button>}
    </div>;
    // A direct visit to Resumes may finish reading the profile outside the navigation transition.
    const editorReady = useDeferredValue(editorOpen && !!preferences && !!profile, false);
    if (!profile) return <article className="cp">{failure ?? <p role="status">Opening career profile…</p>}</article>;

    const entries = profile.experiences.filter(e => e.kind === kind);
    const item = entries.find(e => e.id === selected) ?? entries[0];
    const facts = profile.facts.filter(f => f.experienceId === item?.id);
    const confirmed = profile.facts.filter(f => f.status === "confirmed");
    const defaults = confirmed.filter(f => !f.alternate).length;
    const browsing = view === "facts" || view === "addExperience" || view === "editExperience" || view === "addFact" || typeof view === "object";
    const editing = browsing && view !== "facts";
    const title = view === "details" ? "Personal information" : view === "preview" ? "Confirmed highlights" :
        view === "library" ? "Skills" : asking ? "Profile review" : browsing ? sections[kind].title : "Career profile";
    function navigate(next: View) {
        setMessage("");
        setError(undefined);
        setView(next);
    }
    function home() {
        navigate("home");
        requestAnimationFrame(() => heading.current?.focus());
    }
    function show(section: EntryKind, id?: string) {
        setSavedFact(undefined);
        setKind(section);
        setSelected(id);
        navigate(id ? "facts" : "addExperience");
    }
    function preview(tag = "") {
        setFilter(tag);
        navigate("preview");
    }
    const controls = { save: run, busy, cancel: () => item ? show(kind, item.id) : home() };
    const related = profile.experiences.find(e => e.id === item?.workId);
    return <>
        <div hidden={!resumes}>
            <Suspense fallback={<p className="cp" role="status">Opening resume editor…</p>}>
                {editorOpen && preferences && editorReady ? <Resumes preferences={preferences} career={career} profile={profile}
                    details={contactInfo.details} active={resumes} initial={tailored} close={closeEditor}/> :
                    resumes && <p className="cp" role="status">Opening resume editor…</p>}
            </Suspense>
        </div>
        <div hidden={resumes}>
            <Suspense fallback={<p className="cp" role="status">Opening import…</p>}>
                {importing && <ResumeImport initialFolder={importing === "folder"} career={career} close={leaveImport} finish={next => {
                    setProfile(next);
                    setError(undefined);
                    void contactInfo.load();
                    setMessage("Selected items saved to your profile.");
                    leaveImport();
                }}/>}
            </Suspense>
            <article hidden={!!importing} className={browsing ? "cp cp-browse" : "cp"} aria-busy={busy}>
                <div className="cp-row cp-heading">
                    <h1 tabIndex={-1} ref={heading}>{title}</h1>
                    {view === "home" && !asking && <div className="cp-row cp-tools">
                        <SudoButton type="button" variant="outline" isDisabled={busy}
                            onClick={event => openImport(event.currentTarget, "folder")}><FolderSearch size={16}/>Explore folder</SudoButton>
                        <SudoButton type="button" isDisabled={busy}
                            onClick={event => openImport(event.currentTarget, "resume")}><FileUp size={16}/>{pending ? "Review import" : "Import resume"}</SudoButton>
                    </div>}
                    {(!editing || !item) && view !== "home" && view !== "details" && <button type="button" className="cp-link"
                        disabled={busy} onClick={home}><ArrowLeft size={15}/>Back to profile</button>}
                </div>
                {failure}
                {message && <div role="status" className="cp-imported"><Check size={16}/>{message}</div>}
                <div hidden={view !== "home"}>
                    {!asking && <>
                        {contactInfo.warning && <p role="alert">{contactInfo.warning}</p>}
                        <PersonalInfo info={contactInfo} edit={() => navigate("details")}/>
                    </>}
                    <div className={asking ? undefined : "cp-overview"}>
                        {!asking && <Sections profile={profile} visit={section => {
                            if (section === "library") navigate("library");
                            else show(section, profile.experiences.find(e => e.kind === section)?.id);
                        }}/>}
                        <div>
                            {!asking && preferences && <ResumePreferences value={preferences} save={async next => {
                                if (!await career.savePreferences(next)) return false;
                                setPreferences(next);
                                return true;
                            }}/>}
                            {!asking && <ApplicationPreferences answers={answers}/>}
                            <ProfileAgent profile={profile} career={career} open={asking}
                                toggle={value => { setAsking(value); setError(undefined); setMessage(""); }} confirm={run} busy={busy}/>
                            {!asking && <section className="cp-panel cp-summary">
                                <h2>Highlights</h2>
                                <p>{profile.facts.length ? "Confirmed " + confirmed.length + " of " + profile.facts.length :
                                    "Add bullets to jobs and projects, then confirm them for resumes and answers."}</p>
                                {!!confirmed.length && <>
                                    <div className="cp-stats">
                                        <div><strong>{defaults}</strong>Default</div>
                                        <div><strong>{confirmed.length - defaults}</strong>Optional</div>
                                    </div>
                                    <button type="button" className="cp-link" onClick={() => preview()}>View confirmed highlights <ArrowRight size={15}/></button>
                                </>}
                            </section>}
                        </div>
                    </div>
                </div>
                {view === "details" && <DetailsEditor info={contactInfo} close={saved => {
                    home();
                    if (saved) setMessage("Contact details saved on this device.");
                }}/>}
                {view === "library" && <TagLibrary key={profile.revision} library={profile.tags} facts={profile.facts}
                    preview={preview} save={run} busy={busy} cancel={() => setError(undefined)}/>}
                {view === "preview" && <Preview profile={profile} filter={filter} show={id => {
                    const entry = profile.experiences.find(e => e.id === id)!;
                    show(entry.kind, id);
                }}/>}
                {browsing && <div className={item ? "cp-grid" : "cp-grid cp-create"}>
                    {item && <div className="cp-list" ref={list}>
                        <div className="cp-row">
                            <h2>{entries.length} {entries.length === 1 ? "entry" : "entries"}</h2>
                            <button type="button" className="cp-link" disabled={busy || editing}
                                onClick={() => navigate("addExperience")}><Plus size={15}/>Add {kind === "work" ? "job" : entryLabels[kind].toLowerCase()}</button>
                        </div>
                        {entries.map(entry => <button type="button" key={entry.id} className="cp-choice"
                            aria-current={entry.id === item?.id && view !== "addExperience" ? "true" : undefined}
                            disabled={busy || editing} onClick={() => show(entry.kind, entry.id)}>
                            <span><strong>{entry.title}</strong>{entry.organization ?? "Independent project"}
                                <small>{[entry.start, entry.end === "present" ? "Present" : entry.end].filter(Boolean).join(" – ")}</small></span>
                        </button>)}
                    </div>}
                    <section ref={detail} className="cp-panel cp-detail" aria-label="Entry details">
                        {view === "addExperience" || view === "editExperience"
                            ? <ExperienceEditor entries={profile.experiences} initialKind={kind} hasBullets={view === "editExperience" && facts.length > 0}
                                {...controls} item={view === "editExperience" ? item : undefined}/> :
                            item && (view === "addFact" || typeof view === "object"
                                ? <FactEditor {...controls} library={profile.tags} owner={item} item={typeof view === "object" ? view : undefined}/> :
                                <>
                                    <div className="cp-row cp-title">
                                        <Role item={item}/>
                                        <SudoButton type="button" variant="ghost" size="small" isDisabled={busy}
                                            onClick={() => navigate("editExperience")}><Pencil size={14}/>Edit {kind === "work" ? "job" : entryLabels[kind].toLowerCase()}</SudoButton>
                                    </div>
                                    {related && <button type="button" className="cp-link cp-related" onClick={() => show("work", related.id)}>
                                        Related work · {related.title} · {related.organization}<ArrowRight size={14}/></button>}
                                    {hasHighlights(item) && <Highlights key={item.id} {...controls} library={profile.tags} facts={facts} saved={savedFact}
                                        edit={fact => navigate(fact ?? "addFact")}/>}
                                </>)}
                    </section>
                </div>}
            </article>
        </div>
    </>;
}
