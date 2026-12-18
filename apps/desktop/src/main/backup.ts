/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Backup
 */

import {
    copyFileSync,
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
import { openUsageStore } from "@get-hired/agent-settings/usage";
import { openCareerStore } from "@get-hired/career-storage";

const databases = ["career.sqlite", "operations.sqlite", "preferences.sqlite", "accounts.sqlite"];

// VACUUM INTO includes committed WAL pages. Never migrate the recovery copy.
export function backupForUpdate(directory: string) {
    const root = join(directory, "update-backups");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const pending = mkdtempSync(join(root, ".pending-"));
    const ready = "snapshot-" + pending.slice(-6);
    try {
        for (const name of databases) {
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
                db.prepare("VACUUM INTO ?").run(copy);
            } finally {
                db.close();
            }
            if (name === "career.sqlite" || name === "operations.sqlite") {
                const trial = join(pending, "migration.sqlite");
                copyFileSync(copy, trial);
                const open = name === "career.sqlite" ? openCareerStore : openUsageStore;
                open(trial).close();
                rmSync(trial);
            }
        }
        renameSync(pending, join(root, ready));
    } finally {
        rmSync(pending, { force: true, recursive: true });
    }
    for (const name of readdirSync(root)) {
        if (name !== ready && /^snapshot-[a-zA-Z0-9]{6}$/.test(name)) {
            rmSync(join(root, name), { recursive: true });
        }
    }
}

// On first launch after a replacement, exercise the incoming migrations before
// any live store is opened. This also covers manual installs over older builds.
export function prepareProfile(directory: string, version: string) {
    const marker = join(directory, "desktop-version");
    if (existsSync(marker) && readFileSync(marker, "utf8") === version) {
        return;
    }
    if (databases.some((name) => existsSync(join(directory, name)))) {
        backupForUpdate(directory);
    }
    mkdirSync(directory, { recursive: true });
    writeFileSync(marker, version);
}
