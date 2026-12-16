/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Root
 * @description Schema
 */

import { migrateProfile, type CareerProfile } from "@get-hired/career-profile";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { readProfile, writeChanges } from "./records.ts";

const schema = `
    CREATE TABLE profile (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        revision INTEGER NOT NULL CHECK(revision >= 0)
    ) STRICT;
    INSERT INTO profile VALUES (1, 0);
    CREATE TABLE experiences (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, organization TEXT NOT NULL,
        start_date TEXT NOT NULL, end_date TEXT NOT NULL
    ) STRICT;
    CREATE TABLE bullets (
        id TEXT PRIMARY KEY,
        experience_id TEXT NOT NULL REFERENCES experiences(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK(source_type IN ('personal','resume','conversation','document')),
        source_reference TEXT NOT NULL,
        review_status TEXT NOT NULL CHECK(review_status IN ('unconfirmed','confirmed','disputed','rejected')),
        confirmed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        CHECK((review_status = 'confirmed') = (confirmed_at IS NOT NULL))
    ) STRICT;
    CREATE INDEX bullets_by_experience ON bullets(experience_id);
    CREATE TABLE tags (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('technology','skill','competency','unclassified')),
        description TEXT NOT NULL,
        UNIQUE(type, normalized_name)
    ) STRICT;
    CREATE TABLE tag_aliases (
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        alias TEXT NOT NULL, normalized_alias TEXT NOT NULL,
        PRIMARY KEY(tag_id, normalized_alias)
    ) STRICT;
    CREATE INDEX alias_lookup ON tag_aliases(normalized_alias);
    CREATE TABLE bullet_tags (
        bullet_id TEXT NOT NULL REFERENCES bullets(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        origin TEXT NOT NULL CHECK(origin IN ('user','agent')),
        status TEXT NOT NULL CHECK(status IN ('suggested','accepted','rejected')),
        PRIMARY KEY(bullet_id, tag_id)
    ) STRICT;
    CREATE INDEX bullets_by_tag ON bullet_tags(tag_id, status);
`;

// The caller holds the write transaction through validation, import and version change.
export function initialize(db: DatabaseSync) {
    const version = db.prepare("PRAGMA user_version").get()!.user_version;
    if (version === 3) return;
    if (version === 0) initializeProfile(db);
    else if (version !== 1 && version !== 2) throw new Error("Unsupported career database version");
    if (version !== 2) db.exec(`
        CREATE TABLE contact_details (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            data TEXT NOT NULL CHECK(json_valid(data))
        ) STRICT;
    `);
    db.exec(`
        CREATE TABLE resume_review (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            draft TEXT NOT NULL CHECK(json_valid(draft))
        ) STRICT;
        PRAGMA user_version = 3;
    `);
}

function initializeProfile(db: DatabaseSync) {
    const legacy = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='career'").get();
    db.exec(schema);
    if (legacy) {
        const row = db.prepare("SELECT revision, data FROM career WHERE id = 1").get()!;
        const profile = migrateProfile({ ...JSON.parse(String(row.data)), revision: row.revision });
        const empty: CareerProfile = { revision: 0, experiences: [], facts: [], tags: [] };
        writeChanges(db, empty, profile);
        if (!isDeepStrictEqual(readProfile(db), profile)) throw new Error("Career migration verification failed");
        db.exec("DROP TABLE career");
    }
}
