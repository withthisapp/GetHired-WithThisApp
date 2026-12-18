/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Tracker
 */

import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
    privacy, type RecordedAnswer, type RecordDetail, type Report, type Tracked,
    type TrackerCommand, type TrackerResult, type TrackSource
} from "@get-hired/career-application";
import type { Transaction } from "./index.ts";

const columns = `r.id, r.status, r.created, r.updated, r.applied, r.interviewed, r.offered, r.followUp,
    r.notes, r.resume, r.step, json_extract(s.source,'$.title') AS title, json_extract(s.source,'$.employer') AS employer,
    json_extract(s.source,'$.location') AS location, json_extract(s.source,'$.url') AS url`;
const joined = " FROM application_records r JOIN application_snapshots s ON s.record=r.id ";
const plain = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

function identity(link: string) {
    if (!link) return { url: "", external: "" };
    const u = new URL(link);
    if (u.protocol !== "https:" || u.username || u.password) throw new Error("Invalid job link");
    u.hash = "";
    for (const name of [...u.searchParams.keys()]) {
        if (!/^(job_?id|gh_jid|currentJobId|jk|vjk|requisitionId|postingId|id)$/i.test(name)) u.searchParams.delete(name);
    }
    u.searchParams.sort();
    u.pathname = u.pathname.replace(/\/+$/, "");
    const host = u.hostname;
    const path = u.pathname;
    const q = u.searchParams;
    const id = /(^|\.)linkedin\.com$/.test(host) ? q.get("currentJobId") ?? path.match(/\/jobs\/view\/(?:.*-)?(\d+)$/)?.[1] :
        /(^|\.)indeed\.com$/.test(host) ? q.get("jk") ?? q.get("vjk") :
            /(^|\.)greenhouse\.io$/.test(host) ? q.get("gh_jid") ?? path.match(/\/jobs\/(\d+)/)?.[1] :
                /(^|\.)(lever\.co|ashbyhq\.com)$/.test(host) ? path.match(/^\/[^/]+\/([^/]+)/)?.[1] :
                    /(^|\.)(myworkdayjobs|myworkdaysite)\.com$/.test(host) ? path.match(/_([^/]+)(?:\/apply(?:\/[^/]+)?)?$/)?.[1] :
                        q.get("jobId") ?? q.get("requisitionId") ?? q.get("gh_jid");
    return { url: u.href, external: id ? host.replace(/^www\./, "") + "/" + id : "" };
}

function similarText(a: string, b: string) {
    const words = (s: string) => new Set(plain(s).match(/[\p{L}\d]+/gu));
    const x = words(a);
    const y = words(b);
    if (Math.min(x.size, y.size) < 12) return false;
    let overlap = 0;
    for (const word of x) if (y.has(word)) overlap++;
    return overlap / (x.size + y.size - overlap) >= 0.8;
}

export function trackerStore(db: DatabaseSync, transaction: Transaction) {
    function event(id: string, message: string, time = Date.now()) {
        db.prepare("INSERT INTO application_events(record,time,message) VALUES(?,?,?)").run(id, time, message);
        db.prepare("UPDATE application_records SET updated=? WHERE id=?").run(time, id);
    }
    function read(id: string) {
        const item = db.prepare("SELECT " + columns + joined + "WHERE r.id=?").get(id) as unknown as Tracked | undefined;
        if (!item) throw new Error("Application no longer exists");
        return item;
    }
    function detail(id: string): RecordDetail {
        const row = db.prepare("SELECT source,report,answers,pdf IS NOT NULL AS hasPDF FROM application_snapshots WHERE record=?").get(id);
        if (!row) throw new Error("Snapshot not found");
        const events = db.prepare("SELECT time,message FROM application_events WHERE record=? ORDER BY id DESC").all(id);
        return {
            ...read(id), events: events as unknown as RecordDetail["events"], hasPDF: !!row.hasPDF,
            description: JSON.parse(String(row.source)).description, report: row.report ? JSON.parse(String(row.report)) : undefined,
            answers: JSON.parse(String(row.answers))
        };
    }
    function lookup(source: TrackSource) {
        const { url, external } = identity(source.url);
        const stable = url && !/\/(form|apply|application|jobs|search|careers)?$/i.test(url);
        const exact = db.prepare(`SELECT id FROM job_postings
            WHERE (external=? AND external<>'') OR (url=? AND url<>'' AND (external='' OR ?='' OR external=?))
            ORDER BY external=? DESC, rowid DESC LIMIT 1`).get(external, stable ? url : "", external, external, external);
        if (exact) return { posting: String(exact.id), similar: false };
        if (source.jobId && source.description && !external) {
            const cached = db.prepare("SELECT id FROM job_postings WHERE url=? AND description=? AND external='' ORDER BY rowid DESC LIMIT 1")
                .get(url, source.description);
            if (cached) return { posting: String(cached.id), similar: false };
        }
        if (source.description || source.employer) {
            const candidates = db.prepare("SELECT * FROM job_postings ORDER BY rowid DESC").iterate();
            for (const row of candidates) {
                const metadata = source.employer && source.location && plain(source.employer) === plain(String(row.employer)) &&
                    plain(source.title) === plain(String(row.title)) && plain(source.location) === plain(String(row.location));
                if (metadata || source.description && (plain(source.description) === plain(String(row.description)) ||
                    similarText(source.description, String(row.description)))) return { posting: String(row.id), similar: true };
            }
        }
    }
    function status(id: string, next: Tracked["status"], automatic = false) {
        const row = read(id);
        if (row.status === next || automatic && row.status !== "Applying") return;
        const time = Date.now();
        const sent = ["Applied", "Interview", "Offer", "Rejected"].includes(next);
        const interviewed = next === "Interview";
        db.prepare(`UPDATE application_records SET status=?, applied=coalesce(applied,?), interviewed=coalesce(interviewed,?),
            offered=coalesce(offered,?) WHERE id=?`).run(next, sent ? time : null, interviewed ? time : null, next === "Offer" ? time : null, id);
        event(id, automatic ? "Applied · site confirmation" : next, time);
    }
    function open(command: Extract<TrackerCommand, { source: TrackSource }>, report?: Report): TrackerResult {
        const { url, external } = identity(command.source.url);
        const source = { ...command.source, url };
        const continuing = command.action === "begin" && command.continuing && db.prepare(
            "SELECT posting FROM application_records WHERE id=? AND status IN ('Applying','Saved') AND applied IS NULL").get(command.continuing);
        const found = continuing ? { posting: String(continuing.posting), similar: false } : lookup(source);
        const last = continuing && command.action === "begin" ? { id: command.continuing } : found && db.prepare("SELECT id FROM application_records WHERE posting=? ORDER BY created DESC,rowid DESC LIMIT 1")
            .get(found.posting);
        const match = last && read(String(last.id));
        if (command.action === "check" || match && !found?.similar && command.action === "save") {
            return { match, similar: found?.similar };
        }
        const begin = command.action === "begin";
        const posting = found && !found.similar ? found.posting : randomUUID();
        if (begin && match && !found?.similar && !command.again && (match.applied || !["Saved", "Applying"].includes(match.status))) {
            return { match, error: "This job is already tracked. Choose Apply again for a new attempt." };
        }
        const reuse = !!match && !found?.similar && begin && !command.again && !match.applied;
        const id = reuse ? match.id : randomUUID();
        if (!reuse) {
            const now = Date.now();
            db.prepare("INSERT OR IGNORE INTO job_postings VALUES (?,?,?,?,?,?,?)")
                .run(posting, external, url, source.title, source.employer, source.location, source.description);
            db.prepare("INSERT INTO application_records(id,posting,status,created,updated) VALUES (?,?,?,?,?)")
                .run(id, posting, begin ? "Applying" : "Saved", now, now);
            db.prepare("INSERT INTO application_snapshots(record,source) VALUES (?,?)").run(id, JSON.stringify(source));
            event(id, begin ? "Applying" : "Saved", now);
        } else {
            if (match.status === "Saved") status(id, "Applying");
            // Keep the original job link as a multi-page application changes URLs.
            if (source.description && !continuing) db.prepare("UPDATE application_snapshots SET source=? WHERE record=?")
                .run(JSON.stringify({ ...source, url: match.url || source.url }), id);
        }
        if (report) saveReport(id, report);
        if (begin && command.step && (!reuse || match.step !== command.step)) {
            db.prepare("UPDATE application_records SET step=? WHERE id=?").run(command.step, id);
            event(id, "Form · " + command.step);
        }
        return { match: read(id) };
    }

    function saveReport(id: string, report: Report) {
        db.prepare(`UPDATE application_snapshots SET report=? WHERE record=? AND record IN
            (SELECT id FROM application_records WHERE applied IS NULL AND status IN ('Saved','Applying'))`).run(JSON.stringify(report), id);
    }
    function answer(id: string, change: RecordedAnswer) {
        if (privacy({ label: change.question }) || !change.question.trim() || change.question.length > 500) return;
        const row = db.prepare(`SELECT answers FROM application_snapshots JOIN application_records ON id=record
            WHERE record=? AND status='Applying' AND applied IS NULL`).get(id);
        if (!row) return;
        const answers: RecordedAnswer[] = JSON.parse(String(row.answers));
        const previous = answers.find(a => a.question === change.question);
        if (previous) Object.assign(previous, change);
        else if (answers.length < 100) answers.push(change);
        db.prepare("UPDATE application_snapshots SET answers=? WHERE record=?").run(JSON.stringify(answers), id);
    }
    function attach(id: string, bytes: Uint8Array, name: string, signature?: string) {
        return transaction("BEGIN IMMEDIATE", () => {
            const item = detail(id);
            if (item.applied && item.hasPDF) throw new Error("This application has a frozen PDF");
            const key = createHash("sha256").update(signature ?? bytes).digest("hex").slice(0, 10);
            db.prepare("UPDATE application_snapshots SET pdf=? WHERE record=?").run(bytes, id);
            db.prepare("UPDATE application_records SET resume=? WHERE id=?").run(name.slice(0, 120) + " · " + key, id);
            event(id, signature ? "Resume attached by autofill" : "PDF added manually");
            return { item: detail(id) };
        });
    }
    function run(command: TrackerCommand, report?: Report): TrackerResult {
        if (command.action === "list") return {
            records: db.prepare("SELECT " + columns + joined +
                "ORDER BY r.updated DESC, r.rowid DESC").all() as unknown as Tracked[]
        };
        if (command.action === "due") return {
            due: Number(db.prepare(
                "SELECT count(*) AS n FROM application_records WHERE followUp<>'' AND followUp<=?").get(command.day)?.n)
        };
        if (command.action === "detail") return { item: detail(command.id) };
        if (command.action === "pdf") return {
            bytes: db.prepare("SELECT pdf FROM application_snapshots WHERE record=?")
                .get(command.id)?.pdf as Uint8Array | undefined
        };
        if (command.action === "check") return open(command);
        return transaction("BEGIN IMMEDIATE", () => {
            if ("source" in command) return open(command, report);
            const { id } = command;
            if (command.action === "remove") {
                const row = db.prepare("DELETE FROM application_records WHERE id=? RETURNING posting").get(id);
                if (row) db.prepare("DELETE FROM job_postings WHERE id=? AND NOT EXISTS (SELECT 1 FROM application_records WHERE posting=?)")
                    .run(row.posting, row.posting);
                return {};
            }
            if (command.action === "confirm") status(id, "Applied", true);
            if (command.action === "edit") {
                const old = read(id);
                if (command.status) status(id, command.status);
                if (command.notes !== undefined && old.notes !== command.notes) {
                    db.prepare("UPDATE application_records SET notes=? WHERE id=?").run(command.notes, id);
                    event(id, "Notes updated");
                }
                if (command.followUp !== undefined && old.followUp !== command.followUp) {
                    db.prepare("UPDATE application_records SET followUp=? WHERE id=?").run(command.followUp, id);
                    event(id, command.followUp ? "Follow up on " + command.followUp : "Follow-up cleared");
                }
                if (command.resume !== undefined && old.resume !== command.resume && !detail(id).hasPDF) {
                    db.prepare("UPDATE application_records SET resume=? WHERE id=?").run(command.resume, id);
                    event(id, "Resume label updated");
                }
            }
            return { item: detail(id), match: read(id) };
        });
    }
    return { run, attach, answer, saveReport };
}
