/**
 * @author GetHired Contributors
 * @package Tools Release
 * @namespace Root
 * @description Transaction
 */

import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface Write {
    path: string;
    before: string | null;
    after: string | null;
}
const recovery = ".changeset/.release-apply";

export function snapshot(root: string, path: string) {
    const file = join(root, path);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat) {
        return null;
    }
    if (!stat.isFile()) {
        throw new Error("Expected regular file " + path);
    }
    return readFileSync(file, "utf8");
}

function pending(db: DatabaseSync): Write[] | undefined {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='pending'").get()) {
        return;
    }
    const row = db.prepare("SELECT writes FROM pending WHERE id=1").get();
    if (!row) {
        return;
    }
    const writes = JSON.parse(String(row.writes));
    if (
        !Array.isArray(writes) ||
        !writes.length ||
        writes.some(
            (w) =>
                typeof w?.path !== "string" ||
                !/^(?:\.changeset\/[a-z0-9-]+\.md|(?:[a-zA-Z0-9_-]+\/)+(?:version\.json|\.changeset\/history\/\d{4}-Q[1-4]\/(?:CHANGELOG\.md|ledger\.yaml)))$/.test(
                    w.path,
                ) ||
                [w.before, w.after].some((v) => v !== null && typeof v !== "string"),
        )
    ) {
        throw new Error("Invalid release journal");
    }
    return writes;
}

export function preview<T>(root: string, plan: () => T) {
    const file = join(root, recovery, "state.sqlite");
    if (!existsSync(file)) {
        const result = plan();
        if (!existsSync(file)) {
            return result;
        }
    }
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        db.exec("BEGIN");
        if (pending(db)) {
            throw new Error("Interrupted release. Run make version-packages to finish it first.");
        }
        return plan();
    } finally {
        db.close();
    }
}

export function apply(root: string, plan: () => Write[]) {
    const dir = join(root, recovery);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(dir, "state.sqlite"));
    try {
        // Keep the lock across the journal commit and file renames.
        db.exec(
            "PRAGMA synchronous=FULL; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE;" +
                "CREATE TABLE IF NOT EXISTS pending(id INTEGER PRIMARY KEY CHECK(id=1), writes TEXT NOT NULL) STRICT; COMMIT",
        );
        const recorded = pending(db);
        const writes = recorded ?? plan();
        if (!writes.length) {
            return "empty";
        }
        const check = (w: Write) => {
            const current = snapshot(root, w.path);
            if (current !== w.before && current !== w.after) {
                throw new Error("Release input changed: " + w.path);
            }
            return current !== w.after;
        };
        writes.forEach(check);
        if (!recorded) {
            db.prepare("INSERT INTO pending VALUES(1, ?)").run(JSON.stringify(writes));
        }
        const temp = join(dir, "next.tmp");
        rmSync(temp, { force: true });
        for (const write of writes) {
            if (!check(write)) {
                continue;
            }
            const file = join(root, write.path);
            if (write.after === null) {
                unlinkSync(file);
            } else {
                mkdirSync(dirname(file), { recursive: true });
                writeFileSync(temp, write.after, { flag: "wx", flush: true });
                renameSync(temp, file);
            }
        }
        db.exec("DELETE FROM pending");
        return recorded ? "recovered" : "applied";
    } finally {
        db.close();
    }
}
