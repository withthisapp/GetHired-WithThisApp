/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Transaction
 */

import type { DatabaseSync } from "node:sqlite";
export type Transaction = <T>(begin: "BEGIN" | "BEGIN IMMEDIATE", work: () => T) => T;

export function createTransaction(db: DatabaseSync): Transaction {
    return (begin, work) => {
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
}
