/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Resumes
 */

import { resumeContent } from "@get-hired/career-application";
import { checkedVersion, defaults, preferenceSchema, versionSchema } from "@get-hired/career-profile/resume";
import type { DatabaseSync } from "node:sqlite";
import { readProfile } from "./records.ts";
import type { Transaction } from "./transaction.ts";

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

    function versions() {
        return db
            .prepare("SELECT selection FROM resumes ORDER BY rowid DESC")
            .all()
            .map((row) => versionSchema.parse(JSON.parse(String(row.selection))));
    }

    function saveVersion(input: unknown) {
        return transaction("BEGIN IMMEDIATE", () => {
            const profile = readProfile(db);
            const v = checkedVersion(input, profile);
            const job = db
                .prepare(
                    "SELECT applications.id,selection FROM applications JOIN resumes ON resumes.id=resume_id WHERE resume_id=?",
                )
                .get(v.id);
            const next = { ...v, version: v.version + 1 };
            const data = JSON.stringify(next);
            const result =
                v.version === 0
                    ? db.prepare("INSERT OR IGNORE INTO resumes VALUES(?,?,?)").run(v.id, 1, data)
                    : db
                          .prepare("UPDATE resumes SET version=?, selection=? WHERE id=? AND version=?")
                          .run(next.version, data, v.id, v.version);
            if (!result.changes) {
                return null;
            }
            if (job) {
                db.prepare("UPDATE applications SET data=json_remove(data,'$.letter') WHERE id=?").run(job.id!);
                if (preferences().learn) {
                    const original = versionSchema.parse(JSON.parse(String(job.selection)));
                    const before = resumeContent(original, profile).resume;
                    const after = resumeContent(next, profile).resume;
                    if (before !== after) {
                        db.prepare(
                            "INSERT INTO writing_feedback(job,document,before,after,revision) VALUES(?,?,?,?,?)",
                        ).run(job.id!, "resume", before, after, profile.revision);
                    }
                }
            }
            return next;
        });
    }
    function removeVersion(id: string, version: number) {
        return (
            db
                .prepare(
                    "DELETE FROM resumes WHERE id=? AND version=? AND id NOT IN (SELECT resume_id FROM applications)",
                )
                .run(id, version).changes === 1
        );
    }

    return { preferences, savePreferences, versions, saveVersion, removeVersion };
}
