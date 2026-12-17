/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Assistant
 */

import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import { ApplicationForm } from "./application/form.tsx";
import { usePanelDraft, type DraftCache } from "./application/state.ts";
import type { useApplications } from "./applications.ts";
import { ContactFields } from "@get-hired/ui-career/contacts";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { CareerAPI } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { Sparkles, X } from "lucide-react";
import { lazy, Suspense, useDeferredValue, useEffect, useRef, useState } from "react";
import "./assistant.css";

const Resume = lazy(() => import("./application/materials.tsx"));

export default function AssistantPanel({ assistant, loading, close, contactInfo, tailor, application, career, cache, tabId, documentKey, answers }: {
    answers: SavedAnswers;
    cache: DraftCache; tabId: number; documentKey: string;
    application: ReturnType<typeof useApplications>; career: CareerAPI;
    tailor: (report: Report) => void;
    assistant: AssistantAPI; loading: boolean; close: () => void; contactInfo: ContactInfo;
}) {
    const scroll = useRef<HTMLDivElement>(null);
    const { materials: job, posting, expired } = application;
    const showMaterials = useDeferredValue(!!job, false);
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const { draft, update } = usePanelDraft(cache, tabId, documentKey, jobId);
    const kind = application.page?.kind;
    const primary = kind === "submitted" ? "Applied" : kind === "application" || kind === "step" ? "Form" :
        posting || expired ? "Job & resume" : draft.manual ? "Form" : "Assistant";
    const [tab, setTab] = useState<string>(primary);
    const [deleting, setDeleting] = useState(false);
    const { details, warning } = contactInfo;
    const text = draft.text ?? job?.description ?? expired?.description ?? posting?.description ?? "";
    const [working, setBusy] = useState(false);
    const busy = working;
    useEffect(() => {
        setTab(primary);
        scroll.current?.scrollTo(0, 0);
    }, [primary, kind]);
    useEffect(() => setDeleting(false), [jobId]);
    const [error, setError] = useState("");
    const [note, setNote] = useState("");

    const pendingAction = useRef(false);
    useEffect(() => () => { if (pendingAction.current) assistant.cancel(); }, [assistant]);
    async function run(request: Request): Promise<Result> {
        pendingAction.current = true;
        setBusy(true);
        setError("");
        setNote("");
        try {
            const result = await assistant.run(request);
            if (result.kind === "error") setError(result.message);
            if (result.kind === "matches") update({ matches: { ...draft.matches, ...result.matches } });
            if (result.kind === "job") update({ text: result.text });
            if (result.kind === "report" || result.kind === "expired") application.accept(result);
            if (result.kind === "answer" && job) application.accept(await assistant.run({ action: "load", jobId: job.id }));
            if (result.kind === "forgotten") { application.detach(true); await answers.refresh(); }
            if (result.kind === "progress") {
                const total = request.action === "batch" ? request.values.length : request.action === "add" ? request.count : 0;
                setNote(result.count + " / " + total + (request.action === "add" ? " rows added." : " fields filled.") +
                    (total === result.count ? " Check the page before continuing." : " Form changed. Review remaining fields."));
            }
            if (result.kind === "filled" && request.action === "fill") {
                if (result.saveFailed) setError("Field filled, but the answer could not be saved.");
                else if (request.remember) {
                    if (request.remember === "shared" || request.remember === "job") await answers.refresh();
                    else await contactInfo.load();
                    setNote("Answer saved and field filled. Check the website.");
                } else setNote("Field filled. Check the value on the page.");
            }
            return result;
        } catch {
            const message = "Assistant unavailable. Try reopening the panel.";
            setError(message);
            return { kind: "error", message };
        } finally { pendingAction.current = false; setBusy(false); }
    }
    function changeTab(name: string) {
        scroll.current?.scrollTo(0, 0);
        if (name === "Form") update({ manual: true });
        setTab(name);
        setError("");
        setNote("");
    }
    return <section className="ga" aria-label="Application assistant">
        <div className="ga-row ga-header"><h2><Sparkles size={17}/>{tab === "Form" ? "Application" : tab}</h2>
            <button type="button" aria-label="Close assistant" onClick={close}><X size={18}/></button></div>
        {kind !== "submitted" && (job || posting || !!application.jobs.length) && <div className="ga-job">
            {posting && !job && !expired && <><strong>{posting.title}</strong>
                <small>{[posting.employer, posting.host].filter(Boolean).join(" · ")}</small></>}
            {(job || expired) && <small>Selected job · {job?.host ?? expired?.host}</small>}
            {!!application.jobs.length && <select aria-label="Application package" disabled={busy} value={job?.id ?? expired?.id ?? ""}
                onChange={e => e.target.value ? run({ action: "load", jobId: e.target.value }) : application.detach()}>
                <option value="">Choose prepared job</option>
                {application.jobs.map(j => <option key={j.id} value={j.id}>{j.title || "Application"} · {j.employer || j.host}{j.stale ? " · Update" : ""}</option>)}
            </select>}
        </div>}
        {kind !== "submitted" && <div className="ga-actions">
            {tab !== "Form" && <button type="button" disabled={busy} onClick={() => changeTab("Form")}>Review form</button>}
            {tab !== "Job & resume" && <button type="button" disabled={busy} onClick={() => changeTab("Job & resume")}>
                {job ? "View resume" : "Job & resume"}</button>}
            {tab !== "My details" && <button type="button" disabled={busy} onClick={() => changeTab("My details")}>My details</button>}
        </div>}
        {error && <p className="ga-error" role="alert">{error}</p>}
        {note && <p className="ga-note" role="status">{note}</p>}
        {application.error && <p role="alert" className="ga-error">{application.error}</p>}
        {application.preparing ? <p role="status">Preparing job materials…
            <button type="button" className="ga-link" onClick={application.cancel}>Cancel</button>
        </p> : working && <p role="status">Working…</p>}
        <div className="ga-scroll" ref={scroll}>
            {tab === "Assistant" && <p>No job or application detected. Choose Review form to check the fields yourself, or open Job &amp; resume to prepare a resume.</p>}
            {tab === "Applied" && <p>This site appears to confirm your application. Check the confirmation on the page.</p>}
            {tab === "Form" && <ApplicationForm version={application.page?.version} draft={draft} update={update} job={job} assistant={assistant}
                details={details} answers={answers} busy={busy} loading={loading} run={run} openDetails={() => changeTab("My details")}/>}
            <div hidden={tab !== "Job & resume"}>
                <Suspense fallback={<p role="status">Opening job materials…</p>}>
                    {job && showMaterials && <Resume key={job.id} job={job} career={career} details={details} tailor={tailor}/>}
                </Suspense>
                {expired && !application.preparing && <p>Materials unavailable. Review the saved description and analyze again.</p>}
                <details open={!job}>
                    <summary>{job ? "Job description" : "Prepare application"}</summary>
                    <p>Review the description before sending it. Prepared materials and drafted answers are saved on this device.</p>
                    <button type="button" className="ga-link" disabled={busy || loading} onClick={() => run({ action: "job" })}>Use page text</button>
                    <label htmlFor="ga-job">Job description</label>
                    <textarea id="ga-job" rows={7} maxLength={16000} value={text} disabled={busy} placeholder="Paste a job description"
                        onChange={e => update({ text: e.target.value })}/>
                    <p>Analyze sends this text and confirmed experience to OpenAI in up to 4 requests. Matching saved jobs are reused.</p>
                    <SudoButton type="button" isDisabled={busy || application.preparing || loading || !text.trim()}
                        onClick={() => run(expired && text === expired.description ?
                            { action: "refresh", jobId: expired.id } : { action: "analyze", text })}>Analyze job</SudoButton>
                </details>
                {(job || expired) && (deleting ? <div className="ga-row">
                    <button type="button" className="ga-link" disabled={busy} onClick={() => setDeleting(false)}>Cancel</button>
                    <button type="button" className="ga-link" disabled={busy} onClick={() => run({ action: "forget", jobId: job?.id ?? expired!.id })}>Confirm deletion</button>
                </div> : <button type="button" className="ga-link" disabled={busy} onClick={() => setDeleting(true)}>Delete job materials</button>)}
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
                <p>Stored locally without extra encryption. Shared with Career profile and your resumes. Clear a field and save to remove it.</p>
                <ContactFields details={details} disabled={busy}/>
                <SudoButton type="submit" isDisabled={busy}>Save details</SudoButton>
            </form>}
        </div>
    </section>;
}
