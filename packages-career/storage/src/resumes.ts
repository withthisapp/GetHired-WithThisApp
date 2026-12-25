/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Resumes
 */

import { resumeContent, type Report } from "@get-hired/career-application";
import {
    checkedVersion,
    defaults,
    preferenceSchema,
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

export function resumeStore(db: DatabaseSync, transaction: Transaction) {
    function preferences() {
        const row = db.prepare("SELECT data FROM resume_preferences WHERE id = 1").get();
        return row ? preferenceSchema.parse(JSON.parse(String(row.data))) : defaults;
    }

    function savePreferences(input: unknown) {
        db.prepare(
            "INSERT INTO resume_preferences VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
        ).run(JSON.stringify(preferenceSchema.parse(input)));
        return true;
    }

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
                !!job && changed && preferences().learn,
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
    function removeVersion(id: string, version: number) {
        return (
            db
                .prepare(
                    "DELETE FROM documents WHERE kind='resume' AND id=? AND head=? AND id NOT IN (SELECT resume_id FROM applications)",
                )
                .run(id, version).changes === 1
        );
    }

    return { preferences, savePreferences, versions, saveVersion, removeVersion };
}
