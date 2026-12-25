/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Index
 */

import { DatabaseSync } from "node:sqlite";
import { answerStore } from "./answers.ts";
import { applicationStore } from "./applications.ts";
import { importStore } from "./imports.ts";
import { profileStore } from "./profile.ts";
import { trackerStore } from "./tracker.ts";
import { resumeStore } from "./resumes.ts";
import { initialize } from "./schema.ts";

import { createTransaction } from "./transaction.ts";
export { careerSchemaVersion } from "./schema.ts";
export type { Transaction } from "./transaction.ts";
export function openCareerStore(file: string) {
    const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
    const transaction = createTransaction(db);
    try {
        transaction("BEGIN IMMEDIATE", () => void initialize(db));
    } catch (error) {
        db.close();
        throw error;
    }

    const profile = profileStore(db, transaction);
    return {
        ...profile,
        tracker: trackerStore(db, transaction),
        ...importStore(db, transaction, profile),
        ...answerStore(db, transaction),
        ...applicationStore(db, transaction, profile.permissions),
        ...resumeStore(db, transaction, profile.permissions),
        close: () => void db.close(),
    };
}
