/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Applications
 */

import type { SolPermissions } from "@get-hired/career-profile";
import { applicationRoute } from "@get-hired/career-application/route";
import {
    resumeContent,
    applicationSchema,
    type Letter,
    type DocumentMemory,
    type Application,
    type JobSummary,
    type Posting,
} from "@get-hired/career-application";
import { revisions, evidenceKey } from "./revisions.ts";
import { documentMemory } from "./document-memory.ts";
import { checkedVersion } from "@get-hired/career-profile/resume";
import type { DatabaseSync } from "node:sqlite";
import { readProfile, readRevision } from "./records.ts";
import type { Transaction } from "./transaction.ts";

export function applicationStore(db: DatabaseSync, transaction: Transaction, permissions: () => SolPermissions) {
    function applications(ids?: ReadonlySet<string>): JobSummary[] {
        if (ids?.size === 0) {
            return [];
        }
        const scope = ids ? "WHERE jobs.id IN (SELECT value FROM json_each(?))" : "ORDER BY updated DESC";
        const rows = db
            .prepare(
                `SELECT jobs.id, title, employer, host, applications.id IS NULL AS stale
            FROM jobs LEFT JOIN applications ON applications.id=jobs.id AND applications.revision=(SELECT revision FROM profile) ${scope}`,
            )
            .all(...(ids ? [JSON.stringify([...ids])] : []));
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

    const docs = revisions(db);
    const memory = documentMemory(db, permissions);
    function application(id: string) {
        const row = db
            .prepare("SELECT data,resume_id FROM applications WHERE id=? AND revision=?")
            .get(id, readRevision(db));
        const job = row && posting(id);
        if (!row || !job) {
            return;
        }
        const data = JSON.parse(String(row.data));
        const profile = readProfile(db);
        const selection = { ...docs.resume(String(row.resume_id)), revision: profile.revision };
        return applicationSchema.parse({
            id,
            host: job.host,
            employer: job.employer,
            description: job.description,
            url: job.url,
            location: job.location,
            ...data,
            letter: docs.letter(id),
            revisions: docs.history(id),
            report: { ...data.report, ...resumeContent(selection, profile) },
        });
    }
    function saveApplication(input: Application, session?: DocumentMemory) {
        return transaction("BEGIN IMMEDIATE", () => {
            const job = applicationSchema.parse(input);
            const profile = readProfile(db);
            const v = checkedVersion(job.report.selection, profile);
            const existing = application(job.id);
            const { strategy, title, requirements } = job.report;
            if (!existing) {
                if (v.version !== 0) {
                    throw new Error("The application changed.");
                }
                rememberPosting({ ...job, title });
                db.prepare("UPDATE jobs SET updated=?,title=? WHERE id=?").run(Date.now(), title, job.id);
                docs.append(
                    v.id,
                    0,
                    "resume",
                    { ...v, version: 1 },
                    resumeContent(v, profile).resume,
                    {
                        evidence: evidenceKey(
                            profile,
                            v,
                            requirements.flatMap((r) => r.sources),
                        ),
                        memories: [...(session?.used ?? [])],
                    },
                    "sol",
                    job.id,
                );
                db.prepare(
                    "INSERT INTO applications VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=excluded.revision,resume_id=excluded.resume_id",
                ).run(
                    job.id,
                    profile.revision,
                    v.id,
                    JSON.stringify({
                        report: { strategy, title, requirements },
                        answers: job.answers,
                        channel: job.channel,
                    }),
                );
                if (job.letter) {
                    docs.saveLetter(job.id, undefined, job.letter, profile, { ...v, version: 1 }, []);
                }
            } else {
                if (existing.report.selection.id !== v.id || existing.report.selection.version !== v.version) {
                    throw new Error("The resume changed.");
                }
                // Auxiliary answers and channel updates never own document heads.
                db.prepare("UPDATE applications SET data=json_patch(data,?) WHERE id=?").run(
                    JSON.stringify({ answers: job.answers, channel: job.channel ?? existing.channel }),
                    job.id,
                );
            }
            if (session) {
                memory.commit(session);
            }
            return application(job.id)!;
        });
    }
    function commitLetter(id: string, expected: string | undefined, letter: Letter, session: DocumentMemory) {
        return transaction("BEGIN IMMEDIATE", () => {
            const current = application(id);
            if (!current) {
                throw new Error("Job changed.");
            }
            memory.commit(session);
            docs.saveLetter(id, expected, letter, readProfile(db), current.report.selection, [...session.used]);
            return application(id)!.letter!;
        });
    }
    function editLetter(id: string, expected: string, text: string) {
        return transaction("BEGIN IMMEDIATE", () => {
            const job = application(id);
            const letter = job?.letter;
            if (!job || !letter || letter.id !== expected || !text.trim() || text.length > letter.target.limit) {
                return;
            }
            docs.saveLetter(
                id,
                expected,
                { ...letter, id: crypto.randomUUID(), text: text.trim(), edited: true, passages: [] },
                readProfile(db),
                job.report.selection,
                [],
                permissions().learn,
            );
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
        documentMemory: memory.open,
        writingPreferences: memory.styles,
        forgetStyle: memory.forget,
        checkMemory: memory.check,
        commitLetter,
        editLetter,
        application,
        saveApplication,
        removeApplication,
    };
}
