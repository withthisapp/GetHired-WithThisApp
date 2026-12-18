/**
 * @author GetHired Contributers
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

export type Transaction = <T>(begin: "BEGIN" | "BEGIN IMMEDIATE", work: () => T) => T;

export function openCareerStore(file: string) {
    const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
    const transaction: Transaction = (begin, work) => {
        db.exec(begin);
        try {
            const result = work();
            db.exec("COMMIT");
            return result;
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    };
    try {
        transaction("BEGIN IMMEDIATE", () => initialize(db));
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
        ...applicationStore(db, transaction),
        ...resumeStore(db, transaction),
        close: () => db.close(),
    };
}
