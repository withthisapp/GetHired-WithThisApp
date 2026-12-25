/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Profile
 */

import {
    defaults,
    preferenceSchema,
    solPermissions,
    applyChange,
    detailsSchema,
    DuplicateTag,
    updateSchema,
    type CareerResult,
} from "@get-hired/career-profile";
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

    function preferences() {
        const row = db.prepare("SELECT data FROM sol_preferences WHERE id = 1").get();
        return row ? preferenceSchema.parse(JSON.parse(String(row.data))) : defaults;
    }

    const permissions = () => solPermissions(preferences());
    function savePreferences(input: unknown) {
        db.prepare("INSERT INTO sol_preferences VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(
            JSON.stringify(preferenceSchema.parse(input)),
        );
        return true;
    }

    function saveDetails(input: unknown) {
        const details = detailsSchema.parse(input);
        db.prepare("INSERT INTO contact_details VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(
            JSON.stringify(details),
        );
    }

    function readDetails() {
        const row = db.prepare("SELECT data FROM contact_details WHERE id = 1").get();
        return row ? detailsSchema.parse(JSON.parse(String(row.data))) : {};
    }

    return {
        permissions,
        preferences,
        savePreferences,
        readDetails,
        saveDetails,
        revision: () => readRevision(db),
        read: () => transaction("BEGIN", () => readProfile(db)),
        update,
    };
}
