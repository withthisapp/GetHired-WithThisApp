/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Assistant
 */

import { contacts, localMapping, skillMenu, suggestedValue, type AssistantAPI, type Contact, type Field,
    type Mapping, type Report, type Request, type Result, type Source } from "@get-hired/agent-assistant";
import { contactLimit, type CareerAPI, type Details } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, ChevronRight, Copy, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./assistant.css";

const keys = Object.keys(contacts) as Contact[];
const storageKey = "assistant-contact-v1";

export function useDetails(career: CareerAPI) {
    const [details, setDetails] = useState<Details | null>();
    const [warning, setWarning] = useState("");
    async function load() {
        setDetails(undefined);
        setWarning("");
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw !== null) {
                const imported = await career.readDetails(JSON.parse(raw));
                if (imported) {
                    setDetails(imported);
                    localStorage.removeItem(storageKey);
                    return;
                }
                setWarning("Could not import previous details. The original is still on this device.");
            }
        } catch {
            setWarning("Could not migrate previous details. Check the saved values before editing.");
        }
        setDetails(await career.readDetails().catch(() => null));
    }
    useEffect(() => { void load(); }, [career]);
    async function save(values: Details) {
        if (!await career.saveDetails(values)) return false;
        setDetails(values);
        return true;
    }
    return { details, load, save, warning };
}

function Sources({ items }: { items: Source[] }) {
    return <details>
        <summary>Supporting bullets ({items.length})</summary>
        {items.map(s => <blockquote key={s.id}>{s.statement}<small>{s.title} · {s.organization}</small></blockquote>)}
    </details>;
}

function Resume({ report }: { report: Report }) {
    const [copied, setCopied] = useState("");
    const groups = new Map<string, string[]>();
    for (const s of report.bullets) {
        const heading = [s.title, s.organization, [s.start, s.end].filter(Boolean).join(" – ")].filter(Boolean).join(" · ");
        groups.set(heading, [...(groups.get(heading) ?? []), s.statement]);
    }
    const text = [...groups].map(([heading, bullets]) => [heading, ...bullets.map(b => "• " + b)].join("\n")).join("\n\n");
    return <>
        <h3>{report.title || "Job requirements"}</h3>
        {report.requirements.map((r, i) => <div key={i} className="ga-card">
            <small>{r.required ? "Required" : "Preferred"} · {r.sources.length ? "Evidence found" : "Needs evidence"}</small>
            <strong>{r.text}</strong>
            {r.sources.length ? <Sources items={r.sources}/> : <p>{r.question || "Add a confirmed bullet if you have this experience."}</p>}
        </div>)}
        <h3>Resume draft</h3>
        {text ? <div className="ga-card">
            <p>Selected from your confirmed bullets. Review before using.</p>
            <div className="ga-copy">{text}</div>
            <button type="button" className="ga-link" onClick={async () => {
                try { await navigator.clipboard.writeText(text); setCopied("Copied"); }
                catch { setCopied("Select the text to copy it manually."); }
            }}><Copy size={14}/>Copy draft</button>
            {copied && <small role="status">{copied}</small>}
        </div> : <p>No matching bullets in your confirmed experience.</p>}
    </>;
}

type Answer = Extract<Result, { kind: "answer" }>;
function Suggestion({ field, mapping, details, busy, run, openDetails }: {
    field: Field; mapping?: Mapping; details: Details; busy: boolean;
    run: (request: Request) => Promise<Result>; openDetails: () => void;
}) {
    const [draft, setDraft] = useState<Answer>();
    const [edit, setEdit] = useState<string>();
    const contact = mapping && mapping !== "question" && mapping !== "manual" ? mapping : undefined;
    const value = edit ?? draft?.text ?? (contact ? suggestedValue(field, details[contact] ?? "") : "");
    const canDraft = mapping === "question" || (!mapping && field.kind === "textarea");
    const select = field.kind === "select";
    const skill = skillMenu(field);
    const manual = mapping === "manual" || (select && mapping === "question");
    return <div className="ga-card">
        <label htmlFor={field.id}>{field.label}</label>
        {manual ? <p>Answer this directly on the site.</p> : <>
            {contact && <small>{contacts[contact]} · {localMapping(field) ? "Local match" : "Luna match"}</small>}
            {skill && <p>Suggest sends the label and matching confirmed skill tags to Luna.</p>}
            {!skill && !contact && !draft && !canDraft && <p>Review manually or try Match fields.</p>}
            {contact && !details[contact] && <button type="button" className="ga-link" onClick={openDetails}>
                Add {contacts[contact].toLowerCase()} to My details <ChevronRight size={14}/></button>}
            {select ? <select id={field.id} disabled={busy} value={value} onChange={e => setEdit(e.target.value)}>
                <option value="">Choose an option</option>
                {field.options.map((o, i) => <option key={i} value={o.text}>{o.text}</option>)}
            </select> : (draft || field.kind === "textarea") ?
                <textarea id={field.id} rows={draft ? 6 : 2} disabled={busy} placeholder="Write your answer" value={value}
                    onChange={e => setEdit(e.target.value)}/> :
                <input id={field.id} value={value} disabled={busy} placeholder="Enter a value" onChange={e => setEdit(e.target.value)}/>}
            {draft && <><small>Sol draft · Check every claim before filling.</small><Sources items={draft.sources}/></>}
            <div className="ga-row">
                {skill && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "option", id: field.id });
                    if (result.kind === "option") setEdit(result.value);
                }}><Sparkles size={14}/>Suggest option</button>}
                {canDraft && !select && !value && <button type="button" className="ga-link" disabled={busy} onClick={async () => {
                    const result = await run({ action: "draft", id: field.id });
                    if (result.kind === "answer") { setDraft(result); setEdit(undefined); }
                }}><Sparkles size={14}/>Draft answer</button>}
                <SudoButton type="button" variant="outline" size="small" isDisabled={busy || !value.trim()}
                    onClick={() => run({ action: "fill", id: field.id, value })}><Check size={14}/>Fill field</SudoButton>
            </div>
        </>}
    </div>;
}

export function AssistantPanel({ assistant, loading, close, contactInfo }: {
    assistant: AssistantAPI; loading: boolean; close: () => void; contactInfo: ReturnType<typeof useDetails>;
}) {
    const scroll = useRef<HTMLDivElement>(null);
    const [tab, setTab] = useState("Form");
    const [fields, setFields] = useState<Field[]>([]);
    const [matches, setMatches] = useState<Record<string, Mapping>>({});
    const { details, warning } = contactInfo;
    const [text, setText] = useState("");
    const [report, setReport] = useState<Report>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [note, setNote] = useState("");
    const [scanError, setScanError] = useState(false);
    const pending = fields.filter(f => !localMapping(f) && !skillMenu(f) && !matches[f.id]);
    useEffect(() => () => assistant.cancel(), [assistant]);
    useEffect(() => {
        if (loading || tab !== "Form" || busy) return;
        let disposed = false;
        let timer: number;
        async function refresh() {
            const result = await assistant.run({ action: "scan" }).catch(() => undefined);
            if (disposed) return;
            setScanError(result?.kind !== "fields");
            setFields(result?.kind === "fields" ? result.fields : []);
            timer = window.setTimeout(refresh, 1400);
        }
        void refresh();
        return () => { disposed = true; clearTimeout(timer); };
    }, [assistant, loading, tab, busy]);

    async function run(request: Request): Promise<Result> {
        setBusy(true);
        setError("");
        setNote("");
        try {
            const result = await assistant.run(request);
            if (result.kind === "error") setError(result.message);
            if (result.kind === "matches") setMatches(prev => ({ ...prev, ...result.matches }));
            if (result.kind === "job") { setText(result.text); setReport(undefined); }
            if (result.kind === "report") setReport(result.report);
            if (result.kind === "filled" && request.action === "fill") {
                setFields(prev => prev.filter(f => f.id !== request.id));
                setNote("Field filled. Check the value on the page.");
            }
            return result;
        } catch {
            const message = "Assistant unavailable. Try reopening the panel.";
            setError(message);
            return { kind: "error", message };
        } finally { setBusy(false); }
    }
    function changeTab(name: string) {
        scroll.current?.scrollTo(0, 0);
        setTab(name);
        setError("");
        setNote("");
    }
    return <section className="ga" aria-label="Application assistant">
        <div className="ga-row ga-header"><h2><Sparkles size={17}/>Assistant</h2>
            <button type="button" aria-label="Close assistant" onClick={close}><X size={18}/></button></div>
        <div className="ga-tabs">{["Form", "Job & resume", "My details"].map(name =>
            <button type="button" key={name} disabled={busy} aria-pressed={name === tab} onClick={() => changeTab(name)}>{name}</button>)}</div>
        {error && <p className="ga-error" role="alert">{error}</p>}
        {note && <p className="ga-note" role="status">{note}</p>}
        {busy && <p role="status">Working…</p>}
        <div className="ga-scroll" ref={scroll}>
            <div hidden={tab !== "Form"}>
                <p>Review each value before you fill it. Sites may save changes immediately.</p>
                {fields.length > 0 && <p>Drafting sends the question and confirmed experience to OpenAI.</p>}
                {!!pending.length && <div className="ga-match">
                    <p>Send {pending.length} unmatched field labels and types to Luna.</p>
                    <SudoButton type="button" size="small" isDisabled={busy || loading}
                        onClick={() => run({ action: "match", ids: pending.map(f => f.id) })}>Match fields</SudoButton>
                </div>}
                {loading ? <p>Loading page…</p> : scanError ? <p>Could not scan this page.</p> :
                    !fields.length ? <div className="ga-empty"><h3>No empty fields found</h3>
                        <p>Open an application form or analyze a job description in Job &amp; resume.</p></div> :
                    fields.map(f => <Suggestion key={f.id} field={f} details={details ?? {}} mapping={localMapping(f) ?? matches[f.id]}
                        busy={busy} run={run} openDetails={() => changeTab("My details")}/>)}
            </div>
            <div hidden={tab !== "Job & resume"}>
                <p>Use selected text or extract the current page. Review the description before sending it.</p>
                <button type="button" className="ga-link" disabled={busy || loading} onClick={() => run({ action: "job" })}>Use page text</button>
                <label htmlFor="ga-job">Job description</label>
                <textarea id="ga-job" rows={7} maxLength={16000} value={text} disabled={busy} placeholder="Paste a job description"
                    onChange={e => { setText(e.target.value); setReport(undefined); }}/>
                <p>Analyze sends this text and confirmed experience to OpenAI for matching and a resume draft.</p>
                <SudoButton type="button" isDisabled={busy || loading || !text.trim()}
                    onClick={() => run({ action: "analyze", text })}>Analyze job</SudoButton>
                {report && <Resume report={report}/>}
            </div>
            {tab === "My details" && warning && <p role="alert">{warning}</p>}
            {tab === "My details" && details === undefined && <p role="status">Loading contact details…</p>}
            {tab === "My details" && details === null && <>
                <p role="alert">Could not read contact details.</p>
                <SudoButton type="button" onClick={contactInfo.load}>Retry</SudoButton>
            </>}
            {details && <form hidden={tab !== "My details"} autoComplete="off" onSubmit={async event => {
                event.preventDefault();
                if (busy) return;
                const values = Object.fromEntries(new FormData(event.currentTarget));
                setBusy(true);
                setError("");
                try {
                    if (!await contactInfo.save(values)) throw new Error();
                    changeTab("Form");
                    setNote("Contact details saved on this device.");
                } catch { setError("Could not save contact details. Try again."); }
                finally { setBusy(false); }
            }}>
                <p>Stored locally without extra encryption. These details are used only for local suggestions. Clear a field and save to remove it.</p>
                {keys.map(k => <label key={k}>{contacts[k]}<input name={k} defaultValue={details[k]} disabled={busy} maxLength={contactLimit}/></label>)}
                <SudoButton type="submit" isDisabled={busy}>Save details</SudoButton>
            </form>}
        </div>
    </section>;
}
