/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Document Memory
 */

import type { SolPermissions } from "@get-hired/career-profile";
import type { DatabaseSync } from "node:sqlite";
import { companyKey, type DocumentMemory, type Posting, type DocumentKind } from "@get-hired/career-application";
import { memoryDeadline, memoryVersion, questionKey, type Lifetime } from "@get-hired/career-profile/answers";

// Edits remain in the revision ledger. Only a scoped style instruction becomes agent memory.
export function documentMemory(db: DatabaseSync, permissions: () => SolPermissions) {
    // Applicants can still review and delete stored styles while Sol's access is off.
    function styles(job: Posting) {
        const company = companyKey(job);
        const preferences: DocumentMemory["preferences"] = [];
        const rows = db
            .prepare(
                "SELECT * FROM agent_memory WHERE kind<>'answer' AND (job_id IS NULL OR job_id=?) AND (company='' OR company=?) ORDER BY updated DESC",
            )
            .all(job.id, company ?? "");
        for (const r of rows) {
            if (!active(Number(r.updated), r.lifetime as Lifetime)) {
                continue;
            }
            const updated = Number(r.updated);
            const scope = r.company ? "company" : "shared";
            preferences.push({
                id: memoryVersion({ id: String(r.id), updated }),
                updated,
                scope: r.job_id ? "job" : scope,
                kind: r.kind as DocumentKind,
                instruction: String(r.answer),
            });
        }
        return preferences;
    }
    function open(job: Posting): DocumentMemory {
        const { learn, reuse } = permissions();
        const result: DocumentMemory = {
            preferences: reuse ? styles(job) : [],
            edits: [],
            used: new Set(),
            decisions: [],
        };
        if (learn && reuse) {
            const company = companyKey(job);
            for (const row of db
                .prepare(
                    `SELECT r.id,r.source_job,r.body,p.body AS original,d.kind,j.employer FROM document_revisions r
            JOIN document_revisions p ON p.id=r.parent JOIN documents d ON d.id=r.document JOIN jobs j ON j.id=r.source_job
            WHERE r.learn=1 ORDER BY r.rowid DESC LIMIT 20`,
                )
                .all()) {
                const before = String(row.original).split("\n");
                const after = String(row.body).split("\n");
                const delta = (a: string[], b: string[]) =>
                    a
                        .filter((line) => !b.includes(line))
                        .join("\n")
                        .slice(0, 1200);
                const sourceCompany = companyKey({ employer: String(row.employer) });
                result.edits.push({
                    id: String(row.id),
                    kind: row.kind as DocumentKind,
                    company: !!sourceCompany,
                    sameJob: row.source_job === job.id,
                    sameCompany: !!sourceCompany && sourceCompany === company,
                    before: delta(before, after),
                    after: delta(after, before),
                });
            }
        }
        return result;
    }
    function active(updated: number, lifetime: Lifetime) {
        return Date.now() < memoryDeadline(updated, lifetime);
    }
    function check(session: DocumentMemory) {
        const { learn, reuse } = permissions();
        if ((!reuse && session.used.size) || ((!learn || !reuse) && session.decisions.length)) {
            return false;
        }
        for (const key of session.used) {
            const row = db
                .prepare("SELECT updated,lifetime FROM agent_memory WHERE kind<>'answer' AND id||':'||updated=?")
                .get(key);
            if (!row || !active(Number(row.updated), row.lifetime as Lifetime)) {
                return false;
            }
        }
        return session.decisions.every((d) =>
            db.prepare("SELECT 1 FROM document_revisions WHERE id=? AND source_job IS NOT NULL").get(d.edit),
        );
    }
    function commit(session: DocumentMemory) {
        if (!check(session)) {
            throw new Error("Document memory changed");
        }
        for (const decision of session.decisions) {
            const row = db
                .prepare(
                    "SELECT r.source_job,j.employer,d.kind FROM document_revisions r JOIN jobs j ON j.id=r.source_job JOIN documents d ON r.document=d.id WHERE r.learn=1 AND r.id=?",
                )
                .get(decision.edit);
            if (!row || !session.edits.some((e) => e.id === decision.edit)) {
                continue;
            }
            const company = decision.scope === "company" ? companyKey({ employer: String(row.employer) }) : "";
            if (company === undefined) {
                continue;
            }
            db.prepare("UPDATE document_revisions SET learn=0 WHERE id=?").run(decision.edit);
            if (decision.scope === "skip") {
                continue;
            }
            db.prepare(
                `INSERT OR IGNORE INTO agent_memory(kind,origin,id,question,normalized,answer,review,job_id,updated,company,context,meaning,source,lifetime)
            VALUES(?,?,?,'Writing preference',?,?,0,?,?,?,'','{}','review',?)`,
            ).run(
                row.kind!,
                row.source_job!,
                crypto.randomUUID(),
                questionKey(decision.instruction),
                decision.instruction,
                decision.scope === "job" ? row.source_job! : null,
                Date.now(),
                company,
                decision.lifetime,
            );
        }
    }
    function forget(job: Posting, version: string) {
        if (!styles(job).some((p) => p.id === version)) {
            return false;
        }
        return (
            db.prepare("DELETE FROM agent_memory WHERE kind<>'answer' AND id||':'||updated=?").run(version).changes ===
            1
        );
    }
    return { open, styles, check, commit, forget };
}
