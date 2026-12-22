/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Backup
 */

import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    renameSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { usageSchemaVersion } from "@get-hired/agent-settings/usage";
import { careerSchemaVersion } from "@get-hired/career-storage";

const databases = {
    "career.sqlite": careerSchemaVersion,
    "operations.sqlite": usageSchemaVersion,
    "preferences.sqlite": undefined,
    "accounts.sqlite": undefined,
};

export function backupForUpdate(directory: string) {
    const root = join(directory, "update-backups");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    // A process exit releases this lock even if it leaves a pending copy behind.
    const lock = new DatabaseSync(join(directory, "update-backups.lock"));
    try {
        lock.exec("BEGIN EXCLUSIVE");
        rotate(directory, root);
    } finally {
        lock.close();
    }
}

// VACUUM INTO includes committed WAL pages.
function rotate(directory: string, root: string) {
    const pending = mkdtempSync(join(root, ".pending-"));
    const ready = "snapshot-" + pending.slice(-6);
    try {
        for (const [name, expected] of Object.entries(databases)) {
            const file = join(directory, name);
            if (!existsSync(file)) {
                continue;
            }
            const copy = join(pending, name);
            const db = new DatabaseSync(file, { readOnly: true });
            try {
                if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") {
                    throw new Error("Database check failed");
                }
                if (expected !== undefined && db.prepare("PRAGMA user_version").get()?.user_version !== expected) {
                    throw new Error("Unsupported database version for " + name);
                }
                db.prepare("VACUUM INTO ?").run(copy);
            } finally {
                db.close();
            }
        }
        renameSync(pending, join(root, ready));
    } finally {
        rmSync(pending, { force: true, recursive: true });
    }
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name !== ready && /^(?:snapshot|\.pending)-[a-zA-Z0-9]{6}$/.test(entry.name)) {
            rmSync(join(root, entry.name), { recursive: true });
        }
    }
}

export function prepareProfile(directory: string, version: string) {
    const marker = join(directory, "desktop-version");
    if (existsSync(marker) && readFileSync(marker, "utf8") === version) {
        return;
    }
    if (Object.keys(databases).some((name) => existsSync(join(directory, name)))) {
        backupForUpdate(directory);
    }
    mkdirSync(directory, { recursive: true });
    writeFileSync(marker, version);
}
