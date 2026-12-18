/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Resumes
 */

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
            const v = checkedVersion(input, readProfile(db));
            const next = { ...v, version: v.version + 1 };
            const data = JSON.stringify(next);
            const result =
                v.version === 0
                    ? db.prepare("INSERT OR IGNORE INTO resumes VALUES(?,?,?)").run(v.id, 1, data)
                    : db
                          .prepare("UPDATE resumes SET version=?, selection=? WHERE id=? AND version=?")
                          .run(next.version, data, v.id, v.version);
            return result.changes === 1 ? next : null;
        });
    }
    function removeVersion(id: string, version: number) {
        return db.prepare("DELETE FROM resumes WHERE id=? AND version=?").run(id, version).changes === 1;
    }

    return { preferences, savePreferences, versions, saveVersion, removeVersion };
}
