/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Form
 */

import { reviewFields } from "./review.ts";
import { RuleAnswer } from "./rule-answer.tsx";
import { CountryFields, applicationDetails } from "@get-hired/ui-career/contacts";
import { contextKind, countryRecord, sponsorship, profileSuggestion } from "@get-hired/career-application";
import { SudoButton } from "@sudoui-react/button/styled";
import { useState } from "react";
import { useAutofill, type FormProps } from "./use-autofill.ts";
import { Suggestion } from "./field.tsx";

export function ApplicationForm(props: FormProps) {
    const { application, draft, update, answers, details, saveDetails, busy, loading, run, openDetails, autofilling, setWorking } = props;
    const { scan, fresh, scanError, sources, progress, issue, log, jobId, applyEdits, start, cancel, report, warn } = useAutofill(props);
    const { rows, edits, remember } = draft;
    const { materials: job, autofill: session, form } = application;
    const fields = scan?.fields ?? [];
    const adding = scan?.add ?? [];
    const settings = scan?.settings;
    const [filter, filterBy] = useState("all");
    const { prepared, questions, pending, values, countries } = reviewFields(scan, draft, answers.items, job, details);
    const letter = job?.answers.findLast(a => a.question === "Cover Letter");
    const slot = fields.find(f => f.letter);
    const complete = scan?.completed ?? 0;
    const requiredDone = scan?.requiredComplete ?? 0;
    const required = fields.filter(f => f.required).length;
    const manual = prepared.filter(p => p.policy.manual).length;
    const available = !!fields.length || !!adding.length || !!scan?.resume || !!complete;
    const shown = prepared.filter(p => filter === "questions" ? p.ask : filter === "required" ? p.field.required : filter === "site" ? p.policy.manual :
        filter === "answers" ? !p.policy.manual : true)
        .sort((a, b) => Number(!!b.field.required) - Number(!!a.field.required));
    const edited = shown.filter(({ field, policy, value, prompt }) =>
        (!prompt || Object.hasOwn(remember, field.id)) &&
        edits[field.id] !== undefined && !policy.review && policy.canFill(value));
    return <>
        {(available || session || progress || issue) && <div className="ga-card ga-materials">
            {(scan?.platform || scan?.frame) && <small>{[scan.platform, scan.frame].filter(Boolean).join(" · ")}</small>}
            {!!(complete + fields.length) && <>
                <div className="ga-row"><strong>This step</strong><span>{complete} / {complete + fields.length} complete</span></div>
                {session && <small>{session.filled} filled by autofill across steps · {values.length} ready now</small>}
                <progress aria-label="Fields complete" max={complete + fields.length} value={complete} />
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
                <input type="hidden" name="countryName" value={country} />
                <CountryFields row={row ?? {}} />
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
                onClick={() => applyEdits(edited)}>Apply my answers ({edited.length})</button>}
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
                        shown.map(({ field, policy, rule, prompt, group, index, entries, value, saved, plan, staleDate }, i) =>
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
                                {prompt && job && details && !Object.hasOwn(remember, field.id) ?
                                    <RuleAnswer field={field} prompt={prompt} job={job} details={details} draft={draft} update={update}
                                        busy={busy} run={run} reuse={settings?.reuse} /> :
                                    <Suggestion key={job?.id} field={field} policy={policy} value={value} jobId={job?.id} employer={job?.employer}
                                        saved={saved} plan={plan} staleDate={staleDate} edited={edits[field.id] !== undefined}
                                        setRemember={scope => update({
                                            remember: { ...remember, [field.id]: scope },
                                            memory: { ...draft.memory, [field.id]: {} }
                                        })}
                                        setOptions={options => update({ memory: { ...draft.memory, [field.id]: { ...draft.memory[field.id], ...options } } })}
                                        setEdit={(text, generated) => update({
                                            ...(generated && !Object.hasOwn(remember, field.id) ? { remember: { ...remember, [field.id]: undefined } } : {}),
                                            edits: { ...edits, [field.id]: text },
                                            memory: { ...draft.memory, [field.id]: { ...draft.memory[field.id], replace: undefined } }
                                        })}
                                        busy={busy} run={run} openDetails={openDetails} />}
                                {prompt && Object.hasOwn(remember, field.id) && <button type="button" className="ga-link" disabled={busy} onClick={() => {
                                    const next = { ...remember };
                                    delete next[field.id];
                                    update({ remember: next });
                                }}>Create a reusable rule</button>}
                            </div>)}
    </>;
}
