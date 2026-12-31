/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Tracker
 */

import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Report, TrackerCommand, TrackerReplies, TrackSource } from "@get-hired/career-application";
import { differentJobs, postingIdentity } from "@get-hired/career-application/route";
import type { Transaction } from "./transaction.ts";
import { exactPosting, similarPosting } from "./tracker/postings.ts";
import { records } from "./tracker/records.ts";
import { snapshots } from "./tracker/snapshots.ts";

export function trackerStore(db: DatabaseSync, transaction: Transaction) {
    const { read, detail, status, event, list } = records(db);
    const { attach, answer, saveReport } = snapshots(db, transaction, { detail, event });
    function open(
        command: Extract<TrackerCommand, { source: TrackSource }>,
        report?: Report,
    ): TrackerReplies["check" | "save" | "begin"] {
        const { url, external } = postingIdentity(command.source.url);
        const source = { ...command.source, url };
        const exact = exactPosting(db, source, external);
        const pending =
            command.action === "begin" &&
            command.continuing &&
            db
                .prepare(
                    `SELECT r.id, r.posting, p.external FROM application_records r JOIN job_postings p ON p.id=r.posting
                    WHERE r.id=? AND r.status IN ('Applying','Saved') AND r.applied IS NULL`,
                )
                .get(command.continuing);
        const continuing =
            pending && (!exact || pending.posting === exact) && !differentJobs(String(pending.external), external)
                ? pending
                : undefined;
        // Similarity is a review hint. Only a check needs to scan the posting history.
        const candidate = exact ?? (command.action === "check" ? similarPosting(db, source) : undefined);
        const last =
            continuing ??
            (candidate
                ? db
                      .prepare(
                          "SELECT id FROM application_records WHERE posting=? ORDER BY created DESC,rowid DESC LIMIT 1",
                      )
                      .get(candidate)
                : undefined);
        const match = last && read(String(last.id));
        if (command.action === "check") {
            return { match, similar: match && !exact };
        }
        if (match && command.action === "save") {
            return { match };
        }
        const begin = command.action === "begin";
        const posting = continuing ? String(continuing.posting) : (exact ?? randomUUID());
        if (begin && match && !command.again && (match.applied || !["Saved", "Applying"].includes(match.status))) {
            return { match, error: "This job is already tracked. Choose Apply again for a new attempt." };
        }
        const reuse = !!match && begin && !command.again && !match.applied;
        const id = reuse ? match.id : randomUUID();
        if (!reuse) {
            const now = Date.now();
            db.prepare("INSERT OR IGNORE INTO job_postings VALUES (?,?,?,?,?,?,?)").run(
                posting,
                external,
                url,
                source.title,
                source.employer,
                source.location,
                source.description,
            );
            db.prepare("INSERT INTO application_records(id,posting,status,created,updated) VALUES (?,?,?,?,?)").run(
                id,
                posting,
                begin ? "Applying" : "Saved",
                now,
                now,
            );
            db.prepare("INSERT INTO application_snapshots(record,source) VALUES (?,?)").run(id, JSON.stringify(source));
            event(id, begin ? "Applying" : "Saved", now);
        } else {
            if (match.status === "Saved") {
                status(id, "Applying");
            }
            // Keep the original job link as a multi-page application changes URLs.
            if (source.description && !continuing) {
                db.prepare("UPDATE application_snapshots SET source=? WHERE record=?").run(
                    JSON.stringify({ ...source, url: match.url || source.url }),
                    id,
                );
            }
        }
        if (report) {
            saveReport(id, report);
        }
        if (begin && command.step && (!reuse || match.step !== command.step)) {
            db.prepare("UPDATE application_records SET step=? WHERE id=?").run(command.step, id);
            event(id, "Form · " + command.step);
        }
        return { match: read(id) };
    }

    type Stored = Exclude<TrackerCommand, { action: "attach" }>;
    function run<C extends Stored>(command: C, report?: Report): TrackerReplies[C["action"]];
    function run(command: Stored, report?: Report): TrackerReplies[Stored["action"]] {
        if (command.action === "list") {
            return { records: list() } satisfies TrackerReplies[typeof command.action];
        }
        if (command.action === "due") {
            return {
                due: Number(
                    db
                        .prepare("SELECT count(*) AS n FROM application_records WHERE followUp<>'' AND followUp<=?")
                        .get(command.day)?.n,
                ),
            } satisfies TrackerReplies[typeof command.action];
        }
        if (command.action === "detail") {
            return { item: detail(command.id) } satisfies TrackerReplies[typeof command.action];
        }
        if (command.action === "pdf") {
            const pdf = db.prepare("SELECT pdf FROM application_snapshots WHERE record=?").get(command.id)?.pdf;
            return { bytes: pdf instanceof Uint8Array ? pdf : undefined };
        }
        if (command.action === "check") {
            return open(command);
        }
        return transaction("BEGIN IMMEDIATE", () => {
            if ("source" in command) {
                return open(command, report);
            }
            const { id } = command;
            if (command.action === "remove") {
                const row = db.prepare("DELETE FROM application_records WHERE id=? RETURNING posting").get(id);
                if (row) {
                    db.prepare(
                        "DELETE FROM job_postings WHERE id=? AND NOT EXISTS (SELECT 1 FROM application_records WHERE posting=?)",
                    ).run(row.posting!, row.posting!);
                }
                return { removed: !!row };
            }
            if (command.action === "confirm") {
                status(id, "Applied", true);
            }
            if (command.action === "edit") {
                const old = read(id);
                if (command.status) {
                    status(id, command.status);
                }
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
