/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Tracker
 */

import { rates, stages, type RecordDetail, type Stage, type Tracked, type TrackerCommand, type TrackerResult } from "@get-hired/career-application";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { BrowserAPI } from "@get-hired/browser-core";
import { Proof } from "@get-hired/ui-career/proof";
import { Bell, ChartNoAxesColumn, Columns3, ExternalLink, List, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./tracker.css";

const format = (time: number) => new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const views = { List, Board: Columns3, Insights: ChartNoAxesColumn };
const due = (record: Tracked, today: string) => !!record.followUp && record.followUp <= today;
const company = (item: Tracked) => item.employer || (item.url ? new URL(item.url).hostname : "Company unspecified");

function Insights({ records }: { records: Tracked[] }) {
    const total = rates(records);
    const versions = new Map<string, Tracked[]>();
    for (const row of records) {
        if (row.applied === null) continue;
        const label = row.resume || "No recorded version";
        const group = versions.get(label) ?? [];
        group.push(row);
        versions.set(label, group);
    }
    return <section className="at-insights">
        <h2>Application outcomes</h2>
        <p>Counts include milestones reached before a later status change. Rates use submitted applications in this selection.</p>
        {([["Submitted", total.sent], ["Interviewed", total.interviewed], ["Offers", total.offered]] as const).map(([name, count]) =>
            <div key={name} className="at-bar"><span>{name}</span><progress aria-label={name} value={count} max={total.sent || 1} /><b>{count}</b></div>)}
        <h2>Resume performance</h2>
        <p>Automatic versions are grouped by resume content and layout. Small samples can give misleading rates.</p>
        <div className="at-table"><table>
            <thead><tr><th>Resume version</th><th>Sent</th><th>Interviews</th><th>Interview rate</th><th>Offers</th><th>Offer rate</th></tr></thead>
            <tbody>{[...versions].sort((a, b) => b[1].length - a[1].length).map(([key, rows]) => {
                const group = rates(rows);
                return <tr key={key}><td>{key}</td><td>{group.sent}</td><td>{group.interviewed}</td>
                    <td>{group.interviewRate}</td><td>{group.offered}</td><td>{group.offerRate}</td></tr>;
            })}</tbody>
        </table></div>
        {!total.sent && <p>Mark a submitted application as Applied to see outcomes here.</p>}
    </section>;
}

export default function Tracker({ assistant, browser, initial, today, refreshDue }: {
    assistant: AssistantAPI; browser: BrowserAPI; initial?: string; today: string; refreshDue(): void;
}) {
    const [records, show] = useState<Tracked[]>([]);
    const [view, switchView] = useState<keyof typeof views>("List");
    const [search, find] = useState("");
    const [stage, filter] = useState("");
    const [reminders, toggle] = useState(false);
    const [since, limit] = useState("");
    const [item, select] = useState<RecordDetail>();
    const [creating, create] = useState(false);
    const [deleting, remove] = useState(false);
    const [bytes, preview] = useState<Uint8Array>();
    const [busy, wait] = useState(false);
    const [error, warn] = useState("");
    const [notice, inform] = useState("");
    const dialog = useRef<HTMLDialogElement>(null);
    const request = async (command: TrackerCommand) => {
        const result = await assistant.track(command).catch((): TrackerResult => ({ error: "Application history unavailable." }));
        if (result.error) throw new Error(result.error);
        return result;
    };
    async function run(work: () => Promise<void>) {
        wait(true);
        warn("");
        inform("");
        try { await work(); }
        catch (e) { warn(e instanceof Error ? e.message : "Unable to update this application."); }
        finally { wait(false); }
    }
    async function load() {
        show((await request({ action: "list" })).records ?? []);
        refreshDue();
    }
    function open(id: string) {
        void run(async () => { select((await request({ action: "detail", id })).item); });
    }
    function close() {
        select(undefined);
        preview(undefined);
        remove(false);
        create(false);
        inform("");
        warn("");
    }
    async function change(command: TrackerCommand) {
        await run(async () => {
            const result = await request(command);
            if (result.item) select(result.item);
            if (command.action === "remove") close();
            else if (command.action === "save" && result.match) {
                create(false);
                select((await request({ action: "detail", id: result.match.id })).item);
            } else if (result.item) {
                if (command.action === "attach") preview(undefined);
                inform("Changes saved.");
            }
            await load();
        });
    }
    useEffect(() => {
        void run(async () => {
            await load();
            if (initial) select((await request({ action: "detail", id: initial })).item);
        });
    }, []);
    const dialogKey = item?.id ?? (creating ? "new" : "");
    useEffect(() => {
        if (dialogKey) dialog.current?.showModal();
        else dialog.current?.close();
    }, [dialogKey]);
    const start = since ? new Date(since + "T00:00:00").getTime() : 0;
    const rows = records.filter(row => (!stage || row.status === stage) && (!reminders || due(row, today)) &&
        (row.applied ?? row.created) >= start && [row.title, company(row), row.location, row.notes, row.resume, row.url]
            .join(" ").toLowerCase().includes(search.trim().toLowerCase()));
    const count = records.filter(r => due(r, today)).length;
    const totals = rates(rows);
    const clear = () => { toggle(false); filter(""); find(""); limit(""); };
    const status = (row: Tracked) => <span className="at-stage" data-stage={row.status}>{row.status}</span>;
    const follow = (row: Tracked) => row.followUp && <span className={due(row, today) ? "at-due" : ""}>{row.followUp}</span>;
    return <div className="at">
        <header className="at-row"><h1>Applications</h1>
            <button className="at-primary" disabled={busy} onClick={() => { create(true); warn(""); }}><Plus size={16} />Add application</button>
        </header>
        <div className="at-summary">
            {([["In progress", rows.filter(r => r.status === "Applying").length], ["Submitted", totals.sent],
            ["Interview rate", totals.interviewRate], ["Offer rate", totals.offerRate]] as const).map(([title, value]) =>
                <div key={title}><span>{title}</span><strong>{value}</strong></div>)}
        </div>
        <div className="at-row at-modes">
            <div role="group" aria-label="Application view">{(Object.keys(views) as (keyof typeof views)[]).map(name => {
                const Icon = views[name];
                return <button key={name} aria-pressed={name === view} onClick={() => switchView(name)}><Icon size={16} />{name}</button>;
            })}</div>
            <button className={count ? "at-due" : ""} aria-pressed={reminders} onClick={() => {
                clear(); toggle(!reminders); if (view === "Insights") switchView("List");
            }}><Bell size={16} />{count} {count === 1 ? "follow-up" : "follow-ups"} due</button>
        </div>
        <div className="at-row at-filter">
            <label><Search size={16} /><input type="search" aria-label="Search applications" placeholder="Search company, role or notes"
                value={search} onChange={e => find(e.target.value)} /></label>
            <select aria-label="Filter by status" value={stage} onChange={e => filter(e.target.value)}>
                <option value="">All statuses</option>{stages.map(name => <option key={name}>{name}</option>)}
            </select>
            <label>Since<input type="date" aria-label="Application date from" value={since} onChange={e => limit(e.target.value)} /></label>
            {(search || stage || reminders || since) && <button onClick={clear}>Clear</button>}
        </div>
        {!dialogKey && error && <p className="at-error" role="alert">{error}</p>}
        {view === "Insights" ? <Insights records={rows} /> : !rows.length ? <div className="at-empty">
            <h2>{busy ? "Loading…" : records.length ? "No matches" : "Start with a job you like"}</h2>
            <p>{records.length ? "Adjust the search or filters." : "Save a job in the assistant, start autofill or add an application here."}</p>
        </div> : view === "List" ? <div className="at-table"><table>
            <thead><tr><th>Position &amp; company</th><th>Status</th><th>Submitted</th><th>Follow-up</th><th>Updated</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
                <td><button disabled={busy} onClick={() => open(row.id)}>{row.title}</button>
                    <small>{[company(row), row.location].filter(Boolean).join(" · ")}</small></td>
                <td>{status(row)}</td><td>{row.applied ? format(row.applied) : "—"}</td>
                <td>{follow(row) || "—"}</td><td>{format(row.updated)}</td>
            </tr>)}</tbody></table></div> :
            <div className="at-board">{stages.filter(name => !stage || name === stage).map(name => {
                const lane = rows.filter(row => row.status === name);
                return <section key={name}><h2>{name} <small>{lane.length}</small></h2>
                    {lane.map(row => <article key={row.id}>
                        <button onClick={() => open(row.id)} disabled={busy}>{row.title}</button>
                        <small>{company(row)}</small>{follow(row)}
                        <select aria-label={"Move " + row.title} disabled={busy} value={row.status}
                            onChange={e => {
                                const status = e.target.value as Stage;
                                void run(async () => { await request({ action: "edit", id: row.id, status }); await load(); });
                            }}>{stages.map(stage => <option key={stage}>{stage}</option>)}</select>
                    </article>)}
                </section>;
            })}</div>}
        <dialog ref={dialog} aria-labelledby="at-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
            <div className="at-row"><h2 id="at-title">{item?.title ?? "Add application"}</h2>
                <button aria-label="Close application" disabled={busy} onClick={close}><X size={18} /></button></div>
            {error && <p className="at-error" role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            {creating && <form onSubmit={e => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const input = (name: string) => String(data.get(name) ?? "").trim();
                void change({
                    action: "save", source: {
                        employer: input("company"), title: input("title"), url: input("url"),
                        location: input("location"), description: input("description")
                    }
                });
            }}>
                <label>Company<input required name="company" maxLength={300} /></label>
                <label>Position<input required name="title" maxLength={300} /></label>
                <label>Location<input name="location" maxLength={240} /></label>
                <label>Job link<input type="url" placeholder="https://" pattern="https://.+" name="url" maxLength={4096} /></label>
                <label>Job description<textarea name="description" rows={6} maxLength={16000} /></label>
                <small>Existing matching job links open their most recent application. Files and notes stay in your local database.</small>
                <button className="at-primary" disabled={busy}>Save application</button>
            </form>}
            {item && <>
                <div className="at-row"><p>{[company(item), item.location].filter(Boolean).join(" · ")}</p>
                    {item.url && <button onClick={() => browser.tab({ action: "new", url: item.url })}>Open job <ExternalLink size={14} /></button>}</div>
                <small>{item.applied ? "Submitted " + format(item.applied) : "Created " + format(item.created)} · {item.url && new URL(item.url).hostname}</small>
                {item.status === "Applying" && <p>{item.step} · Check the site and mark Applied if you already submitted.</p>}
                <form key={item.id} onSubmit={e => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void change({
                        action: "edit", id: item.id, status: data.get("status") as Stage, notes: String(data.get("notes")),
                        followUp: String(data.get("followUp")), resume: item.hasPDF ? undefined : String(data.get("resume")).trim()
                    });
                }}>
                    <div className="at-row">
                        <label>Status<select name="status" defaultValue={item.status}>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></label>
                        <label>Follow up on<input type="date" name="followUp" defaultValue={item.followUp} /></label>
                    </div>
                    {!item.hasPDF && <label>Resume version<input name="resume" maxLength={150} defaultValue={item.resume} placeholder="Optional version label" /></label>}
                    <label>Notes<textarea rows={3} name="notes" maxLength={10000} defaultValue={item.notes} /></label>
                    <button className="at-primary" disabled={busy}>Save changes</button>
                </form>
                <h3>Application snapshot</h3>
                <small>Stored locally without additional encryption. Only supported answers observed by Get Hired are shown.</small>
                <div className="at-row">
                    {item.hasPDF && <button disabled={busy} onClick={() => bytes ? preview(undefined) : run(async () => {
                        preview((await request({ action: "pdf", id: item.id })).bytes);
                    })}>{bytes ? "Hide PDF" : "View saved PDF"}</button>}
                    {(!item.hasPDF || !item.applied) && <button disabled={busy} onClick={() => change({ action: "attach", id: item.id })}>
                        {item.hasPDF ? "Replace saved PDF" : "Add submitted PDF"}</button>}
                </div>
                {item.resume && <small>{item.resume}</small>}
                {bytes && <Proof bytes={bytes} />}
                <details><summary>Job description</summary><p>{item.description || "No description captured."}</p></details>
                {item.report && <details><summary>Job analysis</summary>
                    {item.report.requirements.map((r, i) => <div key={i}><strong>{r.text}</strong>
                        <p>{r.sources.map(s => s.statement).join("\n") || r.question || "No evidence captured."}</p></div>)}
                    <h3>Generated resume text</h3><p>{item.report.resume}</p></details>}
                <details><summary>Answers ({item.answers.length})</summary>
                    {item.answers.map(a => <div key={a.question}><strong>{a.question}</strong>
                        {a.draft && <><small>Sol draft</small><p>{a.draft}</p></>}
                        {a.answer !== undefined && <><small>Last observed answer</small><p>{a.answer || "Cleared"}</p></>}
                    </div>)}</details>
                <h3>Timeline</h3>
                <ol>{item.events.map((event, i) => <li key={i}>{event.message}<small>{new Date(event.time).toLocaleString()}</small></li>)}</ol>
                <div className="at-row">{deleting ?
                    <><button onClick={() => remove(false)}>Cancel</button>
                        <button className="at-error" disabled={busy} onClick={() => change({ action: "remove", id: item.id })}>Delete record and snapshot</button></> :
                    <button className="at-error" onClick={() => remove(true)}>Delete application</button>}
                </div>
            </>}
        </dialog>
    </div>;
}
