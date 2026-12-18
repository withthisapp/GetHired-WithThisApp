/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Profile
 */

import { applyChange, detailsSchema, DuplicateTag, updateSchema, type CareerResult } from "@get-hired/career-profile";
import type { DatabaseSync } from "node:sqlite";
import { readProfile, readRevision, writeChanges } from "./records.ts";
import type { Transaction } from "./transaction.ts";

export function profileStore(db: DatabaseSync, transaction: Transaction) {
    function update(input: unknown): CareerResult {
        const request = updateSchema.safeParse(input);
        if (!request.success) {
            return { ok: false, reason: "invalid" };
        }
        const { revision, change } = request.data;
        // Lock before reading the revision so a stale review cannot overwrite another writer.
        return transaction<CareerResult>("BEGIN IMMEDIATE", () => {
            const current = readProfile(db);
            if (current.revision !== revision) {
                return { ok: false, reason: "conflict" };
            }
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

    function saveDetails(input: unknown) {
        const details = detailsSchema.parse(input);
        db.prepare("INSERT INTO contact_details VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(
            JSON.stringify(details),
        );
    }

    function readDetails(legacy?: unknown) {
        // An interrupted import must never replace newer edits, even a deliberate clear.
        if (legacy !== undefined) {
            db.prepare("INSERT INTO contact_details VALUES (1, ?) ON CONFLICT(id) DO NOTHING").run(
                JSON.stringify(detailsSchema.parse(legacy)),
            );
        }
        const row = db.prepare("SELECT data FROM contact_details WHERE id = 1").get();
        return row ? detailsSchema.parse(JSON.parse(String(row.data))) : {};
    }

    return {
        readDetails,
        saveDetails,
        revision: () => readRevision(db),
        read: () => transaction("BEGIN", () => readProfile(db)),
        update,
    };
}
