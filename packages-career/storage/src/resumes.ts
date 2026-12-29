/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Resumes
 */

import type { SolPermissions } from "@get-hired/career-profile";
import { resumeContent, type Report } from "@get-hired/career-application";
import {
    checkedVersion,
    type DeleteResumeResult,
    type ResumeVersion,
    versionSchema,
} from "@get-hired/career-profile/resume";
import type { DatabaseSync } from "node:sqlite";
import { revisions, evidenceKey } from "./revisions.ts";
import { readProfile } from "./records.ts";
import type { Transaction } from "./transaction.ts";

// Layout choices and version names do not change the claims in a resume.
function content(v: ResumeVersion) {
    return JSON.stringify([
        v.entries.toSorted(),
        v.highlights.toSorted(),
        v.skills.toSorted(),
        !!v.showSummaries,
        !!v.showCourses,
        v.rewrites?.toSorted((a, b) => a.id.localeCompare(b.id)) ?? [],
    ]);
}

export function resumeStore(db: DatabaseSync, transaction: Transaction, permissions: () => SolPermissions) {
    const docs = revisions(db);
    function versions() {
        return db
            .prepare(
                "SELECT payload FROM document_revisions r JOIN documents d ON r.document=d.id WHERE kind='resume' ORDER BY r.rowid DESC",
            )
            .all()
            .map((row) => versionSchema.parse(JSON.parse(String(row.payload))));
    }
    function saveVersion(input: unknown) {
        return transaction("BEGIN IMMEDIATE", () => {
            const profile = readProfile(db);
            const v = checkedVersion(input, profile);
            const row = docs.head(v.id);
            if ((row?.version ?? 0) !== v.version || (row && row.kind !== "resume")) {
                return null;
            }
            const job = db.prepare("SELECT id,data FROM applications WHERE resume_id=?").get(v.id);
            const next = { ...v, version: v.version + 1 };
            const body = resumeContent(next, profile).resume;
            const changed = !!row && content(docs.resume(v.id)) !== content(next);
            const data = job && JSON.parse(String(job.data));
            const requirements: Report["requirements"] = data?.report.requirements ?? [];
            docs.append(
                v.id,
                v.version,
                "resume",
                next,
                body,
                {
                    evidence: evidenceKey(
                        profile,
                        next,
                        requirements.flatMap((r) => r.sources),
                    ),
                },
                "user",
                job ? String(job.id) : undefined,
                !!job && changed && permissions().learn,
            );
            if (job && changed) {
                db.prepare("UPDATE documents SET current=0 WHERE job=?").run(job.id!);
                for (const r of requirements) {
                    r.covered = null;
                }
                data.report.strategy = "";
                db.prepare("UPDATE applications SET data=? WHERE id=?").run(JSON.stringify(data), job.id!);
            }
            return next;
        });
    }
    function deleteResume(id: string, expectedVersion: number): DeleteResumeResult {
        return transaction("BEGIN IMMEDIATE", () => {
            const result = db
                .prepare(
                    "DELETE FROM documents WHERE kind='resume' AND id=? AND head=? AND NOT EXISTS (SELECT 1 FROM applications WHERE resume_id=documents.id)",
                )
                .run(id, expectedVersion);
            if (result.changes === 1) {
                return "deleted";
            }
            // Diagnose the rejected write against the same snapshot. A stale head takes precedence.
            const linked = db
                .prepare(
                    "SELECT 1 FROM documents d JOIN applications a ON a.resume_id=d.id WHERE d.kind='resume' AND d.id=? AND d.head=?",
                )
                .get(id, expectedVersion);
            return linked ? "linked" : "stale";
        });
    }

    return { versions, saveVersion, deleteResume };
}
