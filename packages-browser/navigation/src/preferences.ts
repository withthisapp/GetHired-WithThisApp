/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Root
 * @description Preferences
 */

import { defaultShortcuts, type SiteShortcut, type WorkspaceScreen } from "@get-hired/browser-core";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { restorableURL, secureURL } from "./url.ts";

function shortcuts(input: unknown): SiteShortcut[] | null {
    if (!Array.isArray(input)) {
        return null;
    }
    const sites: SiteShortcut[] = [];
    const seen = new Set<string>();
    for (const site of input) {
        if (typeof site?.name !== "string" || !site.name.trim() || typeof site.url !== "string") {
            return null;
        }
        const url = secureURL(site.url);
        if (!url || seen.has(url)) {
            return null;
        }
        seen.add(url);
        sites.push({ name: site.name.trim(), url });
    }
    return sites;
}

interface Preferences {
    screen: WorkspaceScreen;
    collapsed: boolean;
    urls: string[];
    active: number;
}

function read(db: DatabaseSync): Preferences | undefined {
    const row = db.prepare("SELECT screen, collapsed, urls, active FROM workspace WHERE id = 1").get();
    if (!row) {
        return;
    }
    const { screen, collapsed, active } = row;
    if (
        screen !== "Browser" &&
        screen !== "Environment" &&
        screen !== "Career profile" &&
        screen !== "Resumes" &&
        screen !== "Settings" &&
        screen !== "Applications" &&
        screen !== "Background tasks"
    ) {
        return;
    }
    const urls: unknown = JSON.parse(String(row.urls));
    if (!Array.isArray(urls) || urls.some((url) => restorableURL(url) !== url)) {
        return;
    }
    if (typeof active !== "number" || !Number.isInteger(active) || active < -1 || active >= urls.length) {
        return;
    }
    if (screen === "Browser" && active < 0) {
        return;
    }
    return { screen, collapsed: collapsed === 1, urls, active };
}

export function openPreferences(file: string) {
    let db: DatabaseSync | undefined;
    let initial: Preferences | undefined;
    let write: StatementSync | undefined;
    try {
        db = new DatabaseSync(file);
        db.exec(`CREATE TABLE IF NOT EXISTS workspace (
            id INTEGER PRIMARY KEY CHECK (id = 1), screen TEXT NOT NULL,
            collapsed INTEGER NOT NULL, urls TEXT NOT NULL, active INTEGER NOT NULL
        ) STRICT`);
        write = db.prepare(
            "INSERT OR REPLACE INTO workspace (id, screen, collapsed, urls, active) VALUES (1, ?, ?, ?, ?)",
        );
        db.exec(
            "CREATE TABLE IF NOT EXISTS shortcuts (id INTEGER PRIMARY KEY CHECK (id = 1), sites TEXT NOT NULL) STRICT",
        );
        db.prepare("INSERT OR IGNORE INTO shortcuts (id, sites) VALUES (1, ?)").run(JSON.stringify(defaultShortcuts));
        initial = read(db);
    } catch {
        console.warn("Could not restore the workspace.");
    }

    return {
        initial,
        readShortcuts() {
            if (!db) {
                return null;
            }
            try {
                const row = db.prepare("SELECT sites FROM shortcuts WHERE id = 1").get();
                return shortcuts(JSON.parse(String(row?.sites)));
            } catch {
                return null;
            }
        },
        saveShortcuts(input: unknown) {
            const sites = shortcuts(input);
            if (!db || !sites) {
                return false;
            }
            try {
                return (
                    db.prepare("UPDATE shortcuts SET sites = ? WHERE id = 1").run(JSON.stringify(sites)).changes === 1
                );
            } catch {
                return false;
            }
        },
        save({ screen, collapsed, urls, active }: Preferences) {
            try {
                write?.run(screen, Number(collapsed), JSON.stringify(urls), active);
            } catch {
                console.warn("Could not save the workspace.");
            }
        },
        close: () => db?.close(),
    };
}
