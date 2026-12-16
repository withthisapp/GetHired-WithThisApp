/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Root
 * @description Index
 */

import { applyChange, DuplicateTag, updateSchema, type CareerResult } from "@get-hired/career-profile";
import { DatabaseSync } from "node:sqlite";
import { readProfile, writeChanges } from "./records.ts";
import { initialize } from "./schema.ts";

export function openCareerStore(file: string) {
    const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
    function transaction<T>(begin: "BEGIN" | "BEGIN IMMEDIATE", work: () => T) {
        db.exec(begin);
        try {
            const result = work();
            db.exec("COMMIT");
            return result;
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    }
    try {
        transaction("BEGIN IMMEDIATE", () => initialize(db));
    } catch (error) {
        db.close();
        throw error;
    }

    function update(input: unknown): CareerResult {
        const request = updateSchema.safeParse(input);
        if (!request.success) return { ok: false, reason: "invalid" };
        const { revision, change } = request.data;
        // Lock before reading the revision so a stale review cannot overwrite another writer.
        return transaction<CareerResult>("BEGIN IMMEDIATE", () => {
            const current = readProfile(db);
            if (current.revision !== revision) return { ok: false, reason: "conflict" };
            let profile;
            try {
                profile = applyChange(current, change);
            } catch (error) {
                return { ok: false, reason: error instanceof DuplicateTag ? "duplicateTag" : "invalid" };
            }
            writeChanges(db, current, profile);
            return { ok: true, profile };
        });
    }

    return { read: () => transaction("BEGIN", () => readProfile(db)), update, close: () => db.close() };
}
