/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Applications
 */

import { applicationRoute } from "@get-hired/career-application/route";
import {
    resumeContent,
    applicationSchema,
    type WritingFeedback,
    type Application,
    type JobSummary,
    type Posting,
} from "@get-hired/career-application";
import { checkedVersion, versionSchema } from "@get-hired/career-profile/resume";
import type { DatabaseSync } from "node:sqlite";
import { readProfile, readRevision } from "./records.ts";
import type { Transaction } from "./transaction.ts";

export function applicationStore(db: DatabaseSync, transaction: Transaction) {
    function applications(): JobSummary[] {
        const rows = db
            .prepare(
                `SELECT jobs.id, title, employer, host, applications.id IS NULL AS stale
            FROM jobs LEFT JOIN applications USING(id) ORDER BY updated DESC`,
            )
            .all();
        return rows.map((r) => ({
            id: String(r.id),
            title: String(r.title),
            employer: String(r.employer),
            host: String(r.host),
            stale: !!r.stale,
        }));
    }

    function rememberPosting(job: Posting) {
        db.prepare("INSERT OR IGNORE INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
            job.id,
            job.host,
            job.employer,
            job.title,
            job.description,
            Date.now(),
            job.url ?? "",
            job.location ?? "",
        );
    }

    function posting(id: string) {
        const row = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
        return (
            row && {
                id,
                title: String(row.title),
                employer: String(row.employer),
                host: String(row.host),
                description: String(row.description),
                url: String(row.url),
                location: String(row.location),
            }
        );
    }

    function postingForForm(route: string) {
        // A changed JD can leave multiple saved versions at one URL. Require
        // an explicit selection if the active tab has no current snapshot.
        const rows = db
            .prepare("SELECT id, url FROM jobs WHERE url LIKE ?")
            .all(route + "%")
            .filter((row) => applicationRoute(String(row.url)) === route);
        return rows.length === 1 && rows[0] ? posting(String(rows[0].id)) : undefined;
    }

    function application(id: string) {
        const row = db
            .prepare(
                "SELECT a.data, r.selection FROM applications a JOIN resumes r ON r.id=a.resume_id WHERE a.id=? AND a.revision=?",
            )
            .get(id, readRevision(db));
        const job = row && posting(id);
        if (!job) {
            return;
        }
        const data = JSON.parse(String(row.data));
        const selection = versionSchema.parse(JSON.parse(String(row.selection)));
        return applicationSchema.parse({
            id,
            host: job.host,
            employer: job.employer,
            description: job.description,
            url: job.url,
            location: job.location,
            ...data,
            report: { ...data.report, ...resumeContent(selection, readProfile(db)) },
        });
    }

    function feedback(): WritingFeedback[] {
        return db
            .prepare("SELECT document,before,after FROM writing_feedback WHERE revision=? ORDER BY id DESC")
            .all(readRevision(db))
            .map((row) => ({ document: String(row.document), before: String(row.before), after: String(row.after) }));
    }

    function saveApplication(input: Application) {
        return transaction("BEGIN IMMEDIATE", () => {
            const job = applicationSchema.parse(input);
            const version = checkedVersion(job.report.selection, readProfile(db));
            db.prepare(
                `INSERT INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET updated=excluded.updated, title=excluded.title`,
            ).run(
                job.id,
                job.host,
                job.employer,
                job.report.title,
                job.description,
                Date.now(),
                job.url ?? "",
                job.location ?? "",
            );
            const existing = db
                .prepare(
                    "SELECT resume_id,version FROM applications JOIN resumes ON resumes.id=resume_id WHERE applications.id=?",
                )
                .get(job.id);
            if (!existing) {
                if (version.version !== 0) {
                    throw new Error("The application changed.");
                }
                db.prepare("INSERT INTO resumes VALUES (?,1,?)").run(
                    version.id,
                    JSON.stringify({ ...version, version: 1 }),
                );
            } else if (existing.resume_id !== version.id || existing.version !== version.version) {
                throw new Error("The resume changed.");
            }
            const { strategy, title, requirements } = job.report;
            db.prepare(
                `INSERT INTO applications VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET data=excluded.data`,
            ).run(
                job.id,
                version.revision,
                version.id,
                JSON.stringify({
                    report: { strategy, title, requirements },
                    letter: job.letter,
                    answers: job.answers,
                    channel: job.channel,
                }),
            );
            return application(job.id)!;
        });
    }

    function editLetter(id: string, expected: string, text: string, learn: boolean) {
        return transaction("BEGIN IMMEDIATE", () => {
            const job = application(id);
            const letter = job?.letter;
            if (!job || !letter || letter.id !== expected || !text.trim() || text.length > letter.target.limit) {
                return;
            }
            const edited = { ...letter, id: crypto.randomUUID(), text: text.trim(), edited: true, passages: [] };
            db.prepare("UPDATE applications SET data=json_set(data,'$.letter',json(?)) WHERE id=?").run(
                JSON.stringify(edited),
                id,
            );
            if (learn && text !== letter.text) {
                db.prepare("INSERT INTO writing_feedback(job,document,before,after,revision) VALUES(?,?,?,?,?)").run(
                    id,
                    "letter",
                    letter.text,
                    edited.text,
                    job.report.selection.revision,
                );
            }
            return application(id);
        });
    }

    function removeApplication(id: string) {
        return db.prepare("DELETE FROM jobs WHERE id=?").run(id).changes === 1;
    }

    return {
        applications,
        rememberPosting,
        posting,
        postingForForm,
        feedback,
        editLetter,
        application,
        saveApplication,
        removeApplication,
    };
}
