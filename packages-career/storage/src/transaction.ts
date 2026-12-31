/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Transaction
 */

import type { DatabaseSync } from "node:sqlite";
export type Transaction = <T>(
    begin: "BEGIN" | "BEGIN IMMEDIATE",
    work: () => T & (Extract<T, PromiseLike<unknown>> extends never ? unknown : never),
) => T;

export function createTransaction(db: DatabaseSync): Transaction {
    return (begin, work) => {
        db.exec(begin);
        try {
            const result = work();
            if (
                result &&
                (typeof result === "object" || typeof result === "function") &&
                "then" in result &&
                typeof result.then === "function"
            ) {
                throw new TypeError("SQLite transactions require synchronous work");
            }
            db.exec("COMMIT");
            return result;
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    };
}
