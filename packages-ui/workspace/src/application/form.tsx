/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Form
 */

import { memoryVersion } from "@get-hired/career-profile/answers";
import { CountryFields, applicationDetails } from "@get-hired/ui-career/contacts";
import { contextKind, countryRecord, sponsorship, profileSuggestion, automaticMemory, memoryAdvice, memoryTarget, suggestField, type Field } from "@get-hired/career-application";
import type { AssistantAPI, Request, Result } from "@get-hired/agent-assistant";
import type { Details } from "@get-hired/career-profile";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import { SudoButton } from "@sudoui-react/button/styled";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useApplications } from "../applications.ts";
import { autofill, fieldKey, type Scan } from "./autofill.ts";
import { Suggestion } from "./field.tsx";
import type { PanelDraft, UpdateDraft } from "./state.ts";

export function ApplicationForm({ application, draft, update, assistant, answers, details, saveDetails, refreshDetails, busy, loading, run, openDetails, autofilling, setWorking }: {
    application: ReturnType<typeof useApplications>; autofilling: boolean; setWorking(active: boolean): void;
    draft: PanelDraft; update: UpdateDraft; assistant: AssistantAPI; answers: SavedAnswers;
    details?: Details | null; saveDetails: ContactInfo["save"]; refreshDetails: ContactInfo["load"]; busy: boolean; loading: boolean; run(request: Request): Promise<Result>; openDetails(): void;
}) {
    const { rows, edits, matches, remember } = draft;
    const { materials: job, expired, posting, autofill: session, form } = application;
    const version = application.page?.version;
    const jobId = job?.id ?? expired?.id ?? posting?.id;
    const active = useRef<AbortController | undefined>(undefined);
    const [sources, explain] = useState<string[]>([]);
    const [progress, report] = useState("");
    const [log, setLog] = useState<string[]>([]);
    const [issue, warn] = useState("");
    const [scan, show] = useState<Scan>();
    const [fresh, mark] = useState(false);
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [filter, filterBy] = useState("all");
    const [scanError, setScanError] = useState(false);
    const prepared = fields.map(field => {
        const suggestion = suggestField(field, matches[field.id], edits[field.id], rows, answers.items, job, details, scan?.history);
        const { policy, value, saved } = suggestion;
        const advice = memoryAdvice(field, policy.mapping);
        const chosen = Object.hasOwn(remember, field.id);
        const automatic = settings?.learn && edits[field.id] !== undefined && !chosen;
        const proposed = automatic ? automaticMemory(field, policy, value, job, saved) : remember[field.id];
        const oldContact = proposed && proposed === policy.contact ? details?.[proposed] : undefined;
        const scope = automatic && oldContact === value.trim() ? undefined : proposed;
        const scopes = policy.memoryScopes.filter(s => policy.canSave(s, value, job?.id, job));
        const target = scope && scope !== policy.contact ?
            memoryTarget(field, answers.items, scope, job?.id, job, policy.mapping) : undefined;
        const previous = target?.previous;
        const options = draft.memory[field.id];
        const previousContact = oldContact && oldContact !== value.trim() ? oldContact : undefined;
        const replace = previousContact ?? (previous && memoryVersion(previous));
        const lifetime = options?.lifetime ?? previous?.lifetime ?? advice.duration;
        const blocked = !!scope && (!scopes.includes(scope) || !!replace && options?.replace !== replace);
        const save = { remember: scope, jobId: target ? job?.id : undefined, replace, lifetime: target ? lifetime : undefined };
        const automaticRule = suggestion.rule?.value && settings?.reuse && edits[field.id] === undefined;
        const skipped = suggestion.rule?.skip && settings?.reuse && edits[field.id] === undefined;
        const ask = !skipped && !automaticRule && !policy.manual && (!value || policy.review || !!suggestion.rule || !!saved && !policy.canBatch(value, saved, scope, settings?.reuse) || !!field.unverified ||
            edits[field.id] !== undefined);
        return { ...suggestion, ask, plan: { advice, scopes, target, save, blocked, automatic, previousContact, accepted: options?.replace === replace } };
    });
    const questions = prepared.filter(p => p.ask);
    const pending = prepared.filter(({ field, policy, saved }) => (policy.allowMatch || job && contextKind(field) &&
        field.decision?.context?.job !== job.id) && !saved && !edits[field.id]);
    const values = prepared.flatMap(({ field, policy, rule, value, saved }) => {
        const profile = rule?.value && settings?.reuse ? true as const : undefined;
        return edits[field.id] === undefined && (profile || !rule && policy.canBatch(value, saved, remember[field.id], settings?.reuse)) ?
            [{ id: field.id, value, profile, memory: saved && memoryVersion(saved) }] : [];
    });
    const countries = [...new Set(questions.flatMap(({ rule }) => rule?.country ? [rule.country] : []))];
    const letter = job?.answers.findLast(a => a.question === "Cover Letter");
    const slot = fields.find(f => f.letter);
    useEffect(() => {
        if (loading || busy) { mark(false); return; }
        let disposed = false;
        async function refresh() {
            const result = await assistant.run({ action: "scan" }).catch(() => undefined);
            if (result?.kind === "fields") {
                if (result.learnedDetails) await refreshDetails();
                if (result.learned || result.conflicts) await answers.refresh();
            }
            if (disposed) return;
            setScanError(result?.kind !== "fields");
            if (result?.kind === "fields") {
                if (result.conflicts) report("Your answer changed. Review the conflict in My details → Application preferences before reuse.");
                else if (result.changedDetails) report("Your entry differs from My details. Open My details to update it.");
                else if (result.learned || result.learnedDetails) report("Remembered your changes locally. Review or remove them in My details.");
            }
            show(result?.kind === "fields" ? result : undefined);
            mark(result?.kind === "fields");
        }
        void refresh();
        return () => { disposed = true; };
    }, [assistant, loading, busy, version]);

    function cancel() {
        if (active.current) {
            active.current.abort();
            active.current = undefined;
            assistant.cancel();
            setWorking(false);
        }
    }
    useLayoutEffect(() => {
        report("");
        warn("");
        explain([]);
        return cancel;
    }, [jobId, form, assistant]);

    async function start(target: Field[], seen = new Set<string>(), remaining = 100) {
        if (active.current || busy || !details || answers.error || !answers.ready || !scan?.token || !fresh) return;
        if (target.length > remaining) {
            application.stopAutofill();
            warn("Autofill paused after scanning up to 100 fields. Review this step before restarting.");
            return;
        }
        const controller = active.current = new AbortController();
        mark(false);
        setWorking(true);
        warn("");
        seen.add(JSON.stringify(["step", scan.step]));
        for (const field of target) seen.add(fieldKey(field, scan.step));
        async function request(input: Request, status: string) {
            controller.signal.throwIfAborted();
            report(status);
            const result = await assistant.run(input);
            if (result.kind === "matches" && !controller.signal.aborted) {
                const lines = target.flatMap(field => {
                    const item = result.decisions?.[field.id];
                    if (!item) return [];
                    const mapping = result.matches[field.id];
                    const source = item.context ? [item.context.kind, item.context.country, item.context.rechecked && "Rechecked", item.context.approved ? "Conditions match" : "Needs review"].filter(Boolean).join(" · ") : item.column ?? (typeof mapping === "object" ? mapping.confirm ? "Confirm saved answer" : "Saved answer" : mapping);
                    const confidence = Math.round((typeof mapping === "object" && item.reuse || item.confidence) * 100) + "%";
                    const lifetime = item.lifetime === "always" ? "No expiry" : item.lifetime && item.lifetime + " days";
                    const route = item.source && item.source !== "saved_answer" && item.sourceConfidence !== undefined ?
                        item.source.replaceAll("_", " ") + " " + Math.round(item.sourceConfidence * 100) + "%" : undefined;
                    return [[field.label, source, confidence, route,
                        item.relation, item.reuse && mapping === "ask" && "Reuse declined", item.scope, lifetime, item.cached && "Cached"].filter(Boolean).join(" · ")];
                });
                setLog(previous => [...previous, ...lines].slice(-100));
            }
            controller.signal.throwIfAborted();
            return result;
        }
        try {
            const plan = await request({ action: "plan", token: scan.token, job: !!jobId }, "Luna is checking this application step…");
            if (plan.kind !== "plan" || plan.action !== "fill_fields") {
                application.stopAutofill();
                report("");
                warn(plan.kind === "error" ? plan.message : plan.kind === "plan" && plan.action === "wait_for_login" ?
                    "Sign in on the site if required, then continue." : plan.kind === "plan" && plan.action === "ready_to_submit" ?
                        "Review the application and submit it yourself." : "Review this step on the site before continuing.");
                return;
            }
            await application.tracking.begin(scan.heading || "Application form", scan.frame);
            controller.signal.throwIfAborted();
            const result = await autofill(target, { draft, details, answers: answers.items, request, update, application, scan, seen, plan });
            controller.signal.throwIfAborted();
            explain(previous => [...previous, ...result.reasons].slice(-100));
            const summary = "Latest batch · " + result.filled + (result.filled === 1 ? " field filled." : " fields filled.");
            report(summary + (result.attached ? " Resume attached." : "") + " Check the site before continuing.");
            warn(result.issue || (plan.local ? "Local autofill only. Save or unlock your OpenAI API key for Luna and Sol." : ""));
            if (result.issue) seen.add("review");
            application.startAutofill(result.jobId, seen, remaining - target.length, (session?.filled ?? 0) + result.filled, scan.frame);
        } catch {
            if (!controller.signal.aborted) {
                application.stopAutofill();
                report("");
                warn("Could not finish autofill. Check the site before trying again.");
            }
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setWorking(false);
            }
        }
    }
    useEffect(() => {
        if (!scan || !fresh || loading || busy || !details || answers.error || !answers.ready) return;
        if (session && session.frame !== scan.frame) {
            application.stopAutofill();
            warn("The form moved to a different frame. Check the site before restarting autofill.");
            return;
        }
        if (application.tracking.duplicate || !application.tracking.ready) return;
        if (!session && !(application.canStart && (settings?.autoStart || application.fromPosting) && scan.platform)) return;
        const target = fields.filter(field => !session?.seen.has(fieldKey(field, scan.step)));
        const add = adding.some(button => !session?.seen.has(JSON.stringify([scan.step, "add", button.section])) &&
            adding.filter(b => b.section === button.section).length === 1 &&
            (job?.history ?? scan.history ?? []).filter(entry => entry.kind === button.section).length > button.count);
        const attach = settings?.upload && scan.resume && !session?.seen.has(JSON.stringify([scan.step, "resume"]));
        if (target.length || add || attach || session && !session.seen.has(JSON.stringify(["step", scan.step]))) void start(target, session?.seen, session?.remaining);
    }, [session, scan, fresh, job, busy, loading, details, answers.error, answers.ready, application.canStart, application.fromPosting, application.tracking.duplicate, application.tracking.ready]);

    const next = scan?.next;
    useEffect(() => {
        if (!session || session.frame !== scan?.frame || !fresh || !settings?.autoNext || !next || busy || loading || active.current || session.seen.has("review")) return;
        const key = JSON.stringify([scan?.step, "next"]);
        if (session.seen.has(key) || session.remaining <= 0) return;
        report("Continuing to the next step in 2 seconds…");
        let deciding = false;
        const timer = setTimeout(async () => {
            deciding = true;
            session.seen.add(key);
            const result = await assistant.run({ action: "next", id: next }).catch(() => undefined);
            deciding = false;
            if (result?.kind !== "progress") warn("Check this step and continue manually.");
            report("");
        }, 2000);
        return () => { clearTimeout(timer); if (deciding) assistant.cancel(); };
    }, [session, fresh, settings?.autoNext, next, busy, loading, scan?.step, scan?.frame, assistant]);
    const complete = scan?.completed ?? 0;
    const requiredDone = scan?.requiredComplete ?? 0;
    const required = fields.filter(f => f.required).length;
    const manual = prepared.filter(p => p.policy.manual).length;
    const available = !!fields.length || !!adding.length || !!scan?.resume || !!complete;
    const shown = prepared.filter(p => filter === "questions" ? p.ask : filter === "required" ? p.field.required : filter === "site" ? p.policy.manual :
        filter === "answers" ? !p.policy.manual : true)
        .sort((a, b) => Number(!!b.field.required) - Number(!!a.field.required));
    const edited = shown.filter(({ field, policy, value }) =>
        edits[field.id] !== undefined && !policy.review && policy.canFill(value));
    async function applyEdits() {
        if (active.current || busy) return;
        const controller = active.current = new AbortController();
        setWorking(true);
        let filled = 0;
        try {
            for (const { field, value, plan } of edited) {
                if (controller.signal.aborted || plan.blocked) return;
                const result = await run({ action: "fill", id: field.id, value, ...plan.save });
                if (result.kind !== "filled") { application.stopAutofill(); break; }
                filled++;
                if (result.saveFailed) { application.stopAutofill(); break; }
            }
            if (controller.signal.aborted) return;
            report(filled + " of " + edited.length + " answers filled. Check the site.");
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setWorking(false);
            }
        }
    }

    return <>
        {(available || session || progress || issue) && <div className="ga-card ga-materials">
            {(scan?.platform || scan?.frame) && <small>{[scan.platform, scan.frame].filter(Boolean).join(" · ")}</small>}
            {!!(complete + fields.length) && <>
                <div className="ga-row"><strong>This step</strong><span>{complete} / {complete + fields.length} complete</span></div>
                {session && <small>{session.filled} filled by autofill across steps · {values.length} ready now</small>}
                <progress aria-label="Fields complete" max={complete + fields.length} value={complete}/>
                <small>{requiredDone} / {requiredDone + required} required complete · {required} required left · {fields.length - required} optional left</small>
                <small>{manual} on site · {prepared.filter(p => p.policy.review).length} to confirm · {fields.filter(f => f.unverified).length} unverified</small>
            </>}
            {(job || scan?.resume || scan?.resumeAttached) && <small>
                {scan?.resumeAttached ? "Resume attached" : job ? "Resume prepared" : "Resume not prepared"}
                {scan?.resume && (scan.resumeRequired ? " · Attachment required" : " · Not attached")}
                {job && " · Sol answers for job: " + job.answers.length}
            </small>}
            {scan?.resume && !settings?.upload && <small>Attach your resume on the site or enable PDF upload in Resume preferences.</small>}
            {!!sources.length && <details><summary>Profile matches ({sources.length})</summary>
                {sources.map((text, index) => <p key={index}>{text}</p>)}</details>}
            {!!log.length && <details>
                <summary>Luna decisions ({log.length})</summary>
                {log.map((entry, index) => <p key={index}>{entry}</p>)}
            </details>}
            {progress && <p role="status">{progress}</p>}
            {issue && <p role="alert" className="ga-error">{issue}</p>}
            {session || autofilling ? <>
                {session && <small>Autofill is on. Review all answers and submit on the site yourself.</small>}
                <button type="button" className="ga-link" onClick={() => {
                    cancel();
                    application.stopAutofill();
                    report("Autofill stopped. Check any fields already filled.");
                }}>Stop autofill</button>
            </> : (!!fields.length || !!adding.length || !!scan?.resume && settings?.upload) && <>
                <strong>{job ? "Resume ready" : jobId ? "Prepare resume and fill" : "Fill with your profile"}</strong>
                <p>{!jobId && "No job detected. Select a job for tailored answers. "}
                    {form ? "Fill up to 100 fields across steps while this panel stays open." :
                        "Fill empty fields on this step."} Review before submitting. Sites may save changes immediately. Applications keeps your attached resume and supported answers locally.</p>
                <small>Luna checks each new step and supported job conditions using labels, instructions and posting context. Profile answers stay local until filled. Sol uses the job and confirmed experience for resumes and answers. Only you can submit.</small>
                <SudoButton type="button" size="small" isDisabled={busy || loading || !fresh || !application.tracking.ready || !answers.ready || !details || !!answers.error}
                    onClick={() => start(fields)}>{application.tracking.duplicate ? "Apply again" : form ? "Start autofill" : "Autofill this step"}</SudoButton>
            </>}
        </div>}
        {letter && job && details?.letter && details.letter !== "skip" && <details className="ga-card" open={!!slot}>
            <summary>Cover letter · Sol</summary><p style={{ whiteSpace: "pre-wrap" }}>{letter.text}</p>
            {slot && <SudoButton type="button" size="small" isDisabled={busy} onClick={() =>
                run({ action: "letter", id: slot.id, jobId: job.id, reviewed: letter.text })}>Attach reviewed PDF</SudoButton>}
        </details>}
        {answers.error && <p role="alert">{answers.error}</p>}
        {settings?.learn && !!fields.length && <small>Automatic memory is on. Review saved answers in My details or choose Use once before filling.</small>}
        {prepared.some(p => p.saved || remember[p.field.id]) && <p>Check saved answers and your edits. Only enabled profile rules can fill protected answers automatically.</p>}
        {job && <>
            {!!values.length && <div className="ga-row">
                <small>{values.length} ready · {fields.length - values.length} to review</small>
                <button type="button" className="ga-link" disabled={busy}
                    onClick={() => run({ action: "batch", jobId: job.id, values })}>Fill application</button>
            </div>}
            {adding.map(button => {
                const total = job.history.filter(e => e.kind === button.section).length;
                const count = Math.min(20, total - button.count);
                return count > 0 && <div className="ga-match" key={button.id}>
                    <p>{button.count} {button.section} rows on page · {total} in profile</p>
                    <SudoButton type="button" size="small" isDisabled={busy} onClick={() =>
                        run({ action: "add", jobId: job.id, id: button.id, section: button.section, count })}>
                        Add {count} {button.section} {count === 1 ? "row" : "rows"}
                    </SudoButton>
                </div>;
            })}
        </>}
        {session && !!fields.length && !busy && <strong>{fields.length} remaining to review</strong>}
        {details && job && !busy && countries.map(country => {
            const { row, issue } = countryRecord(details, country, job.employer);
            const group = questions.filter(p => p.rule?.country === country && edits[p.field.id] === undefined);
            if (!group.length) return null;
            return <form className="ga-card" key={country + JSON.stringify(row)} onSubmit={async event => {
                event.preventDefault();
                const next = applicationDetails(event.currentTarget).eligibility?.[0];
                if (!next || sponsorship(next).conflict) return warn("Check the combined sponsorship answer against the two time periods.");
                const data = { ...details, eligibility: [...(details.eligibility ?? []).filter(item => item !== row), next] };
                const updated = countryRecord(data, country, job.employer);
                if (updated.issue || updated.row !== next) return warn("Check employer, expiry and conflicting rules in My details.");
                setWorking(true);
                try {
                    if (!await saveDetails(data)) return warn("Could not save. Check My details.");
                    warn("");
                    const values = group.flatMap(({ field }) => {
                        const value = profileSuggestion(field, data, job)?.value;
                        return value && settings?.reuse ? [{ id: field.id, profile: true as const, value }] : [];
                    });
                    if (values.length) await run({ action: "batch", jobId: job.id, values });
                    else report("Country preferences saved. Check remaining questions.");
                } finally { setWorking(false); }
            }}>
                <strong>Work authorization · {country}</strong>
                <small>{job.employer} · {job.location} · {group.length} related {group.length === 1 ? "question" : "questions"}</small>
                {issue && <p role="alert">{issue} · Check My details.</p>}
                <small>Check the job country. Leave the combined answer blank if you answered both periods. Enable automatic filling to reuse across jobs.</small>
                <input type="hidden" name="countryName" value={country}/>
                <CountryFields row={row ?? {}}/>
                <SudoButton type="submit" size="small">{row ? "Update country preferences" : "Save country preferences"}</SudoButton>
            </form>;
        })}
        {!!questions.length && !busy && filter !== "questions" && <div className="ga-match ga-ask">
            <p role="status">{questions.length === 1 ? "One question needs your input." : questions.length + " questions need your input."}
                {" "}{questions.filter(p => p.field.required).length} required. Review how each answer will be remembered.</p>
            <button type="button" className="ga-link" onClick={() => filterBy("questions")}>Answer questions</button>
        </div>}
        {!!fields.length && <div className="ga-row ga-review">
            <select aria-label="Review questions" value={filter} onChange={e => filterBy(e.target.value)}>
                <option value="all">All remaining ({fields.length})</option>
                <option value="questions">Needs your input ({questions.length})</option>
                <option value="required">Required ({required})</option>
                <option value="answers">Answer here ({fields.length - manual})</option>
                <option value="site">On site ({manual})</option>
            </select>
            {!!edited.length && <button type="button" className="ga-link" disabled={busy || !fresh || edited.some(p => p.plan.blocked)}
                onClick={applyEdits}>Apply my answers ({edited.length})</button>}
        </div>}
        {!session && prepared.some(({ policy }) => policy.showDraft) &&
            <p>Drafting sends the question, selected job context and confirmed experience to OpenAI in up to 4 requests.</p>}
        {!session && !!pending.length && <div className="ga-match">
            <p>Send {pending.length} field labels, types and instructions to Luna in batches of up to 8. Sol checks proposed matches to saved questions. Answers stay local.</p>
            <SudoButton type="button" size="small" isDisabled={busy || loading}
                onClick={() => run({ action: "match", jobId: job?.id, ids: pending.map(p => p.field.id) })}>Match fields</SudoButton>
        </div>}
        {loading ? <p>Loading page…</p> : scanError ? <p>Could not scan this page.</p> :
            session && !fields.length && !busy ? <p>{scan?.resume ? "Check the resume attachment." : "No empty supported fields. Check the page before submitting."}</p> :
            !fields.length && !adding.length && !scan?.resume ? <div className="ga-empty"><h3>No empty fields found</h3>
                <p>Open an application form or analyze a job description in Job &amp; resume.</p></div> :
            !shown.length && fields.length ? <button type="button" className="ga-link" onClick={() => filterBy("all")}>
                No more questions in this view. Show all remaining fields</button> :
            shown.map(({ field, policy, rule, group, index, entries, value, saved, plan, staleDate }, i) =>
                <div key={field.id}>
                    {!!entries.length && shown.findIndex(p => p.group === group) === i &&
                        <label className="ga-source">{field.section} row {(field.row ?? 0) + 1}
                            <select disabled={busy} value={entries[index] ? index : -1} onChange={event => {
                                const index = Number(event.target.value);
                                const next = { ...edits };
                                for (const p of prepared) if (p.group === group) delete next[p.field.id];
                                update({ rows: { ...rows, [group]: index }, edits: next });
                            }}>
                                <option value={-1}>Enter manually</option>
                                {entries.map((e, n) => <option key={n} value={n}>{e.title} · {e.organization || e.start}</option>)}
                            </select>
                        </label>}
                    {rule && <small>{rule.reason} · {rule.skip && settings?.reuse && edits[field.id] === undefined ? "Skipped · Not currently employed here" : rule.value && settings?.reuse ? "Ready to fill" : "Review in My details"}</small>}
                    {contextKind(field) && <button type="button" className="ga-link" onClick={openDetails}>Manage automatic answers</button>}
                    <Suggestion key={job?.id} field={field} policy={policy} value={value} jobId={job?.id} employer={job?.employer}
                        saved={saved} plan={plan} staleDate={staleDate} edited={edits[field.id] !== undefined}
                        setRemember={scope => update({ remember: { ...remember, [field.id]: scope },
                            memory: { ...draft.memory, [field.id]: {} } })}
                        setOptions={options => update({ memory: { ...draft.memory, [field.id]: { ...draft.memory[field.id], ...options } } })}
                        setEdit={(text, generated) => update({
                            ...(generated && !Object.hasOwn(remember, field.id) ? { remember: { ...remember, [field.id]: undefined } } : {}),
                            edits: { ...edits, [field.id]: text },
                            memory: { ...draft.memory, [field.id]: { ...draft.memory[field.id], replace: undefined } } })}
                        busy={busy} run={run} openDetails={openDetails}/>
                </div>)}
    </>;
}
