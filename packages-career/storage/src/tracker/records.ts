/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Tracker
 * @description Records
 */

import type { DatabaseSync } from "node:sqlite";
import { recordedAnswers, type RecordDetail, type Tracked } from "@get-hired/career-application";

export function readAnswers(raw: unknown) {
    if (typeof raw !== "string") {
        return null;
    }
    try {
        return recordedAnswers.safeParse(JSON.parse(raw)).data ?? null;
    } catch {
        return null;
    }
}

const columns = `r.id, r.status, r.created, r.updated, r.applied, r.interviewed, r.offered, r.followUp,
    r.notes, r.resume, r.step, json_extract(s.source,'$.title') AS title, json_extract(s.source,'$.employer') AS employer,
    json_extract(s.source,'$.location') AS location, json_extract(s.source,'$.url') AS url`;
const joined = " FROM application_records r JOIN application_snapshots s ON s.record=r.id ";

export function records(db: DatabaseSync) {
    function event(id: string, message: string, time = Date.now()) {
        db.prepare("INSERT INTO application_events(record,time,message) VALUES(?,?,?)").run(id, time, message);
        db.prepare("UPDATE application_records SET updated=? WHERE id=?").run(time, id);
    }

    function read(id: string) {
        const item = db.prepare("SELECT " + columns + joined + "WHERE r.id=?").get(id) as unknown as
            | Tracked
            | undefined;
        if (!item) {
            throw new Error("Application no longer exists");
        }
        return item;
    }

    function detail(id: string): RecordDetail {
        const row = db
            .prepare("SELECT source,report,answers,pdf IS NOT NULL AS hasPDF FROM application_snapshots WHERE record=?")
            .get(id);
        if (!row) {
            throw new Error("Snapshot not found");
        }
        const events = db
            .prepare("SELECT time,message FROM application_events WHERE record=? ORDER BY id DESC")
            .all(id);
        return {
            ...read(id),
            events: events as unknown as RecordDetail["events"],
            hasPDF: !!row.hasPDF,
            description: JSON.parse(String(row.source)).description,
            report: row.report ? JSON.parse(String(row.report)) : undefined,
            answers: readAnswers(row.answers),
        };
    }

    function status(id: string, next: Tracked["status"], automatic = false) {
        const row = read(id);
        if (row.status === next || (automatic && row.status !== "Applying")) {
            return;
        }
        const time = Date.now();
        const sent = ["Applied", "Interview", "Offer", "Rejected"].includes(next);
        const interviewed = next === "Interview";
        db.prepare(
            `UPDATE application_records SET status=?, applied=coalesce(applied,?), interviewed=coalesce(interviewed,?),
        offered=coalesce(offered,?) WHERE id=?`,
        ).run(next, sent ? time : null, interviewed ? time : null, next === "Offer" ? time : null, id);
        event(id, automatic ? "Applied · site confirmation" : next, time);
    }

    function list() {
        return db
            .prepare("SELECT " + columns + joined + "ORDER BY r.updated DESC, r.rowid DESC")
            .all() as unknown as Tracked[];
    }
    return { read, detail, event, status, list };
}
