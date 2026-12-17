/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Questions
 */

import { questionLimit, updateSchema, type CareerAPI, type CareerChange, type CareerFact,
    type CareerProfile, type Experience, type ProfileQuestion } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, Check, MessagesSquare, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ExperienceEditor } from "./editors.tsx";

const prompts: Record<ProfileQuestion["kind"], string> = {
    first: "Which role or project would you like to start with?",
    dates: "When did you work on this? Is it still current?",
    timeline: "These periods overlap for the same role. Which dates need a correction?",
    contribution: "What did you personally do in this role or project, and what changed as a result?",
    review: "Is this statement accurate, or would you change it?",
    disputed: "You marked this statement as disputed. What can you verify?",
    metrics: "These statements give different numbers. Which figure or timeframe needs clarification?",
    duplicate: "These bullets match. Should one be excluded or made more specific?",
    ownership: "What was your individual contribution to this work?",
    outcome: "What outcome can you verify? Include it in the bullet if you can.",
    conflict: "These claims may conflict. Which one needs more context or a correction?",
};
const issueNames: Record<ProfileQuestion["kind"], string> = {
    first: "Start your profile", dates: "Missing dates", timeline: "Overlapping dates", contribution: "Missing highlights",
    review: "Needs confirmation", disputed: "Disputed claims", metrics: "Conflicting numbers", duplicate: "Repeated highlights",
    ownership: "Clarify ownership", outcome: "Clarify results", conflict: "Possible conflicts",
};
const keyFor = (q: ProfileQuestion) => [q.kind, q.target, q.other].join("/");
const describe = (e: Omit<Experience, "id">) =>
    [e.kind, e.title, e.organization ?? "Independent project", e.location, e.area, e.score, e.url, e.summary, e.role, e.courses?.join(", "), e.keywords?.join(", "), (e.start || "Unknown start") + " – " + (e.end || "Unknown end")].filter(Boolean).join(" · ");
const statuses = { confirmed: "Confirmed", unconfirmed: "Needs review", disputed: "Disputed", rejected: "Rejected" };

type Proposal = { change: CareerChange; before?: string; after: string; note: string };

function answerFor(profile: CareerProfile, change: CareerChange): Proposal {
    if (change.action === "editExperience" || change.action === "addExperience") {
        const current = change.action === "editExperience" ? profile.experiences.find(e => e.id === change.id) : undefined;
        const count = profile.facts.filter(f => f.experienceId === current?.id && f.status === "confirmed").length;
        return { change, before: current && describe(current), after: describe(change.fields),
            note: count ? count + (count === 1 ? " confirmed bullet" : " confirmed bullets") + " will need review again before use." : "This saves the experience to your profile." };
    }
    if (change.action === "addFact") return { change, after: change.fields.statement,
        note: "This adds a conversation bullet. Review it separately before using it in a resume." };
    if (change.action === "reviewFact" || change.action === "editFact") {
        const fact = profile.facts.find(f => f.id === change.id)!;
        const before = statuses[fact.status] + " · " + fact.statement;
        if (change.action === "reviewFact") return { change, before, after: statuses[change.status] + " · " + fact.statement,
            note: change.status === "confirmed" ? "This allows the bullet to be used in resumes and answers." :
                "The bullet stays on file and will be excluded from future drafts." };
        return { change, before, after: "Needs review · " + change.fields.statement,
            note: "The original source note and tags stay in place. Review the revised bullet before using it." };
    }
    throw new Error("Unsupported answer");
}

function BulletAnswer({ profile, role, fact, propose }: {
    profile: CareerProfile; role: Experience; fact?: CareerFact; propose: (change: CareerChange) => void;
}) {
    const [text, setText] = useState(fact?.statement ?? "");
    const statement = text.trim();
    return <form className="cp-editor" onSubmit={event => {
        event.preventDefault();
        if (!statement) return;
        if (!fact) {
            propose({ action: "addFact", experienceId: role.id, fields: {
                statement, tags: [], source: { type: "conversation", reference: "Profile Agent" },
            } });
            return;
        }
        const tags = profile.tags.flatMap(({ id, name, type }) => type !== "unclassified" &&
            fact.tags.some(link => link.tagId === id && link.status === "accepted") ? [{ name, type }] : []);
        propose({ action: "editFact", id: fact.id, fields: { statement, source: fact.source, tags } });
    }}>
        <label>{fact ? "Revised bullet" : "Your answer"}
            <textarea rows={4} required maxLength={1500} value={text} onChange={e => setText(e.target.value)}
                placeholder="Describe the work in your own words."/>
        </label>
        <div className="cp-actions">
            {fact && statement === fact.statement && <>
                <SudoButton type="button" variant="ghost" onClick={() => propose({ action: "reviewFact", id: fact.id, status: "rejected" })}>
                    Exclude this bullet</SudoButton>
                {fact.status !== "confirmed" && <SudoButton type="button" variant="outline"
                    onClick={() => propose({ action: "reviewFact", id: fact.id, status: "confirmed" })}>Accurate as written</SudoButton>}
            </>}
            <SudoButton type="submit" isDisabled={!statement || statement === fact?.statement}>Review answer</SudoButton>
        </div>
    </form>;
}

function DateAnswer({ role, propose }: { role: Experience; propose: (change: CareerChange) => void }) {
    const [start, setStart] = useState(role.start);
    const [current, setCurrent] = useState(role.end === "present");
    return <form className="cp-editor" onSubmit={e => {
        e.preventDefault();
        const { id, ...fields } = role;
        const end = current ? "present" : String(new FormData(e.currentTarget).get("end"));
        propose({ action: "editExperience", id, fields: { ...fields, start, end } });
    }}>
        <div className="cp-fields">
            <label>Start month<input type="month" min="1000-01" max="9999-12" value={start} onChange={e => setStart(e.target.value)}/></label>
            <label>End month<input name="end" type="month" min={start || "1000-01"} max="9999-12"
                disabled={current} defaultValue={role.end === "present" ? "" : role.end}/></label>
        </div>
        <label className="cp-check"><input type="checkbox" checked={current} onChange={e => setCurrent(e.target.checked)}/>Current</label>
        <div className="cp-actions"><SudoButton type="submit">Review answer</SudoButton></div>
    </form>;
}

function Question({ question, profile, confirm, busy, skip, reviewing }: {
    question: ProfileQuestion; profile: CareerProfile; confirm: (change: CareerChange) => void; busy: boolean; skip: () => void; reviewing: () => void;
}) {
    const [target, setTarget] = useState(question.target);
    const [proposal, setProposal] = useState<Proposal>();
    const [warning, setWarning] = useState("");
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => { heading.current?.focus(); }, [proposal]);
    const fact = profile.facts.find(f => f.id === target);
    const role = profile.experiences.find(e => e.id === (fact?.experienceId ?? target));
    const dates = question.kind === "timeline" || question.kind === "dates";
    function propose(change: CareerChange) {
        const parsed = updateSchema.safeParse({ revision: profile.revision, change });
        if (!parsed.success) { setWarning("Check the fields and date order, then try again."); return; }
        const next = answerFor(profile, parsed.data.change);
        if (next.before === next.after) { setWarning("Change a field or skip this question."); return; }
        setWarning("");
        reviewing();
        setProposal(next);
    }
    return <div className="cp-editor">
        <h2 tabIndex={-1} ref={heading}>{proposal ? "Review this update" : prompts[question.kind]}</h2>
        {proposal && <>
            {role && <p>{describe(role)}</p>}
            {proposal.before && <div><strong>Current</strong><p>{proposal.before}</p></div>}
            <div><strong>After confirmation</strong><p className="cp-answer">{proposal.after}</p></div>
            <p>{proposal.note}</p>
            <div className="cp-actions">
                <SudoButton type="button" variant="ghost" isDisabled={busy} onClick={() => setProposal(undefined)}>Back to answer</SudoButton>
                <SudoButton type="button" isDisabled={busy} onClick={() => confirm(proposal.change)}><Check size={16}/>Confirm update</SudoButton>
            </div>
        </>}
        <div hidden={!!proposal}>
            {question.other ? <fieldset className="cp-pair">
                <legend>Choose the record to review, or skip if both are correct.</legend>
                {[question.target, question.other].map(id => {
                    const item = profile.facts.find(f => f.id === id);
                    const owner = profile.experiences.find(e => e.id === (item?.experienceId ?? id))!;
                    return <label key={id} className="cp-check">
                        <input type="radio" name="record" checked={id === target} onChange={() => { setTarget(id); setWarning(""); }}/>
                        <span>{describe(owner)}{item && <small>{statuses[item.status]} · {item.statement}</small>}</span>
                    </label>;
                })}
            </fieldset> : role && <p className="cp-context">{describe(role)}</p>}
            {warning && <p role="alert" className="cp-error">{warning}</p>}
            {dates && role ? <DateAnswer key={target} role={role} propose={propose}/> :
                question.kind === "first" ? <ExperienceEditor entries={profile.experiences}
                    hasBullets={false} save={propose} busy={busy} reviewAnswer/> :
                <BulletAnswer key={target} profile={profile} role={role!} fact={fact} propose={propose}/>}
            <button className="cp-link" type="button" onClick={skip}>Skip for now</button>
        </div>
    </div>;
}

function CheckBullets({ profile, career, done }: {
    profile: CareerProfile; career: CareerAPI; done: (questions?: ProfileQuestion[]) => void;
}) {
    const [ids, setIds] = useState<string[]>([]);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const bullets = profile.facts.filter(f => f.status === "confirmed" && f.confirmedAt);
    const selected = bullets.filter(f => ids.includes(f.id)).map(({ id, statement }) => ({ id, statement }));
    const active = useRef(false);
    useEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
            career.cancelProfileCheck();
        };
    }, [career]);
    async function send() {
        setPending(true);
        setError("");
        try {
            const result = await career.checkProfile({ mode: "send-selected-bullets-to-openai", revision: profile.revision, selected });
            if (!active.current) return;
            if (!result.ok) setError(result.message);
            else done(result.questions);
        } catch { setError("Could not check the selected bullets. Try again."); }
        finally { setPending(false); }
    }
    return <section className="cp-editor">
        <h2>Look for missing context and conflicting claims</h2>
        <p>Select up to {questionLimit} confirmed bullets. Only the selected texts and their numbers go to OpenAI in up to 3 requests.
            Check for personal or confidential information before sending. Your source notes and My details stay local.</p>
        <fieldset className="cp-pair" disabled={pending}>
            <legend>Choose the exact text to send</legend>
            {bullets.map(f => <label key={f.id} className="cp-check">
                <input type="checkbox" checked={ids.includes(f.id)} disabled={!ids.includes(f.id) && ids.length >= questionLimit}
                    onChange={e => setIds(e.target.checked ? [...ids, f.id] : ids.filter(id => id !== f.id))}/>
                <span>{f.statement}</span>
            </label>)}
        </fieldset>
        {error && <p role="alert" className="cp-error">{error}</p>}
        <div className="cp-actions">
            <SudoButton type="button" variant="ghost" onClick={() => done()}>{pending ? "Cancel check" : "Back"}</SudoButton>
            <SudoButton type="button" isDisabled={!ids.length || pending} onClick={send}>
                {pending ? "Checking…" : "Send selected to OpenAI (" + ids.length + ")"}</SudoButton>
        </div>
    </section>;
}

export function ProfileAgent({ career, profile, open, toggle, confirm, busy }: {
    career: CareerAPI; profile: CareerProfile; open: boolean; toggle: (value: boolean) => void;
    confirm: (change: CareerChange) => void; busy: boolean;
}) {
    const [local, setLocal] = useState<{ revision: number; items: ProfileQuestion[]; error?: string }>();
    const [extra, setExtra] = useState<ProfileQuestion[]>([]);
    const [skipped, setSkipped] = useState<string[]>([]);
    const [priority, setPriority] = useState<ProfileQuestion["kind"]>();
    const [choosing, setChoosing] = useState(false);
    const [editing, setEditing] = useState(false);
    const launcher = useRef<HTMLElement>(null);
    const [note, setNote] = useState("");
    const [retry, setRetry] = useState(0);
    const heading = useRef<HTMLHeadingElement>(null);
    const { revision } = profile;
    useEffect(() => {
        let active = true;
        setNote("");
        setEditing(false);
        setExtra(prev => prev.filter(q => [q.target, q.other].every(id =>
            !id || profile.facts.some(f => f.id === id && f.status === "confirmed"))));
        void career.checkProfile({ revision, mode: "local" }).then(result => {
            if (active) setLocal(result.ok ? { revision, items: result.questions } : { revision, items: [], error: result.message });
        }).catch(() => {
            if (active) setLocal({ revision, items: [], error: "Could not check this profile." });
        });
        return () => { active = false; };
    }, [career, profile, revision, retry]);
    const ready = local?.revision === revision;
    const all = ready ? [...extra, ...local.items] : [];
    const queue = all.filter(item => !skipped.includes(keyFor(item)));
    const current = queue.find(q => q.kind === priority) ?? queue[0];
    useEffect(() => {
        if (open && (choosing || !current)) heading.current?.focus();
    }, [open, choosing, current]);
    if (!open) {
        const issues = new Map<ProfileQuestion["kind"], ProfileQuestion[]>();
        for (const q of queue) {
            if (!issues.has(q.kind)) issues.set(q.kind, []);
            issues.get(q.kind)!.push(q);
        }
        return <section ref={launcher} className="cp-agent">
            <h2><MessagesSquare size={18}/>Profile Agent</h2>
            {!ready ? <p>Checking your profile locally…</p> : local.error ? <p role="alert">{local.error}</p> :
                !queue.length ? <p>{all.length ? "You have skipped questions." : "No gaps found by local checks."}</p> :
                <div className="cp-issues">
                    {Array.from(issues, ([kind, items]) => {
                        const names = new Set(items.map(q => {
                            const id = profile.facts.find(f => f.id === q.target)?.experienceId ?? q.target;
                            return profile.experiences.find(e => e.id === id)?.title;
                        }));
                        return <button key={kind} type="button" disabled={busy} onClick={() => { setPriority(kind); toggle(true); }}>
                            <span><strong>{issueNames[kind]}</strong>
                                <small>{kind === "first" ? "Add your first job or project with guidance." :
                                    [...names].slice(0, 2).join(", ") + (names.size > 2 ? " +" + (names.size - 2) + " more" : "")}</small></span>
                            {kind !== "first" && <b>{items.length}</b>}
                        </button>;
                    })}
                </div>}
            <div className="cp-row">
                <SudoButton type="button" size="small" isDisabled={busy || !ready} onClick={() => { setPriority(undefined); toggle(true); }}>
                    {current?.kind === "first" ? "Start with guidance" : queue.length ? "Review questions (" + queue.length + ")" : "Open profile check"}</SudoButton>
                {profile.facts.some(f => f.status === "confirmed") &&
                    <button type="button" className="cp-link" disabled={busy || !ready} onClick={() => { setPriority(undefined); setChoosing(true); toggle(true); }}>
                        <Sparkles size={14}/>AI review</button>}
            </div>
        </section>;
    }
    return <section className="cp-panel cp-questions cp-editor">
        <div className="cp-row">
            <h2 tabIndex={-1} ref={heading}>Profile Agent</h2>
            <button type="button" disabled={busy} className="cp-link" onClick={() => {
                setChoosing(false);
                setEditing(false);
                toggle(false);
                requestAnimationFrame(() => launcher.current?.querySelector("button")?.focus());
            }}>
                <ArrowLeft size={15}/>Back to profile</button>
        </div>
        {choosing ? <CheckBullets career={career} profile={profile} done={items => {
            setChoosing(false);
            if (!items) return;
            setExtra(prev => [...items, ...prev.filter(q => !items.some(item => keyFor(item) === keyFor(q)))]);
            setSkipped(prev => prev.filter(key => !items.some(item => keyFor(item) === key)));
            setNote(items.length ? "New questions from your selected bullets." : "No additional questions found.");
        }}/> : !ready ? <p role="status">Checking your profile locally…</p> :
            local.error ? <div role="alert">{local.error} <button type="button" className="cp-link"
                onClick={() => setRetry(n => n + 1)}>Retry</button></div> : <>
                {note && <p role="status">{note}</p>}
                {current ? <>
                    <small>{queue.length} remaining · {extra.includes(current) ? "AI suggestion" : "Local check"} · Answers stay local. Only confirmed changes are saved.</small>
                    <div onInput={() => setEditing(true)}>
                        <Question key={revision + keyFor(current)} question={current} profile={profile} busy={busy}
                            confirm={confirm} skip={() => { setEditing(false); setSkipped([...skipped, keyFor(current)]); }}
                            reviewing={() => setEditing(true)}/>
                    </div>
                </> : <p role="status">No more questions for now.</p>}
                {!editing && <div className="cp-row cp-more">
                    {all.length > queue.length && <button className="cp-link" type="button" disabled={busy}
                        onClick={() => setSkipped([])}>Revisit skipped questions</button>}
                    {profile.facts.some(f => f.status === "confirmed") &&
                        <SudoButton type="button" variant="outline" isDisabled={busy} onClick={() => setChoosing(true)}>
                            <Sparkles size={15}/>Check bullets with AI</SudoButton>}
                </div>}
            </>}
    </section>;
}
