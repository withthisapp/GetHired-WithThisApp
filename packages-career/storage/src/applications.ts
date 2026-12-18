/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Applications
 */

import { applicationRoute } from "@get-hired/career-application/route";
import { applicationSchema, type Application, type JobSummary, type Posting } from "@get-hired/career-application";
import { checkedVersion } from "@get-hired/career-profile/resume";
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
        const row = db.prepare("SELECT data FROM applications WHERE id=? AND revision=?").get(id, readRevision(db));
        const job = row && posting(id);
        return (
            job &&
            applicationSchema.parse({
                id,
                host: job.host,
                employer: job.employer,
                description: job.description,
                url: job.url,
                location: job.location,
                ...JSON.parse(String(row.data)),
            })
        );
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
            db.prepare(
                `INSERT INTO applications VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, data=excluded.data`,
            ).run(
                job.id,
                version.revision,
                JSON.stringify({ report: job.report, answers: job.answers, channel: job.channel }),
            );
            return job;
        });
    }

    function removeApplication(id: string) {
        return db.prepare("DELETE FROM jobs WHERE id=?").run(id).changes === 1;
    }

    return { applications, rememberPosting, posting, postingForForm, application, saveApplication, removeApplication };
}
