/**
 * @author GetHired Contributors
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
`;

// Every version change and the legacy JSON import share the caller's transaction.
export function initialize(db: DatabaseSync) {
    const version = Number(db.prepare("PRAGMA user_version").get()!.user_version);
    if (version > 11) {
        throw new Error("Unsupported career database version");
    }
    if (version < 4) {
        initializeSections(db, version);
    }
    if (version < 5) {
        db.exec(`CREATE TABLE resumes (
        id TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK(version > 0), selection TEXT NOT NULL CHECK(json_valid(selection))
    ) STRICT;
    PRAGMA user_version = 5;`);
    }
    if (version < 6) {
        db.exec(`CREATE TABLE resume_preferences (
        id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;
    PRAGMA user_version = 6;`);
    }
    if (version < 7) {
        db.exec(`CREATE TABLE jobs (
        id TEXT PRIMARY KEY, host TEXT NOT NULL, employer TEXT NOT NULL,
        title TEXT NOT NULL, description TEXT NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE applications (
        id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
        data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;
    CREATE INDEX jobs_by_updated ON jobs(updated DESC);
    CREATE TRIGGER expire_applications AFTER UPDATE OF revision ON profile
        WHEN NEW.revision <> OLD.revision BEGIN
            DELETE FROM applications WHERE revision <> NEW.revision;
        END;
    PRAGMA user_version = 7;`);
    }
    if (version < 8) {
        db.exec(`CREATE TABLE application_answers (
        id TEXT PRIMARY KEY, question TEXT NOT NULL, normalized TEXT NOT NULL, answer TEXT NOT NULL,
        review INTEGER NOT NULL CHECK(review IN (0,1)), job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
        updated INTEGER NOT NULL
    ) STRICT;
    CREATE UNIQUE INDEX answer_scope ON application_answers(normalized,review,ifnull(job_id,''));
    PRAGMA user_version = 8;`);
    }
    if (version >= 4 && version < 9) {
        db.exec(`
        ALTER TABLE highlights DROP COLUMN is_default;
        ALTER TABLE highlights ADD COLUMN starred INTEGER NOT NULL DEFAULT 0 CHECK(starred IN (0,1));
    `);
    }
    if (version < 10) {
        db.exec(`
        ALTER TABLE jobs ADD COLUMN url TEXT NOT NULL DEFAULT '';
        ALTER TABLE jobs ADD COLUMN location TEXT NOT NULL DEFAULT '';
        CREATE TABLE job_postings (
            id TEXT PRIMARY KEY, external TEXT NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL,
            employer TEXT NOT NULL, location TEXT NOT NULL, description TEXT NOT NULL
        ) STRICT;
        CREATE INDEX postings_by_external ON job_postings(external);
        CREATE INDEX postings_by_url ON job_postings(url);
        CREATE TABLE application_records (
            id TEXT PRIMARY KEY, posting TEXT NOT NULL REFERENCES job_postings(id), status TEXT NOT NULL,
            created INTEGER NOT NULL, updated INTEGER NOT NULL, applied INTEGER, interviewed INTEGER, offered INTEGER,
            followUp TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', resume TEXT NOT NULL DEFAULT '', step TEXT NOT NULL DEFAULT ''
        ) STRICT;
        CREATE INDEX records_by_posting ON application_records(posting,created DESC);
        CREATE TABLE application_events (
            id INTEGER PRIMARY KEY, record TEXT NOT NULL REFERENCES application_records(id) ON DELETE CASCADE,
            time INTEGER NOT NULL, message TEXT NOT NULL
        ) STRICT;
        CREATE INDEX events_by_record ON application_events(record);
        CREATE TABLE application_snapshots (
            record TEXT PRIMARY KEY REFERENCES application_records(id) ON DELETE CASCADE,
            source TEXT NOT NULL CHECK(json_valid(source)), report TEXT, answers TEXT NOT NULL DEFAULT '[]', pdf BLOB
        ) STRICT;
        PRAGMA user_version = 10;
    `);
    }
    if (version < 11) {
        db.exec(`
        ALTER TABLE application_answers ADD COLUMN company TEXT NOT NULL DEFAULT '';
        ALTER TABLE application_answers ADD COLUMN context TEXT NOT NULL DEFAULT '';
        ALTER TABLE application_answers ADD COLUMN lifetime TEXT CHECK(lifetime IN ('30','90','365','always'));
        ALTER TABLE application_answers ADD COLUMN proposed TEXT;
        DROP INDEX answer_scope;
        CREATE UNIQUE INDEX answer_scope ON application_answers(normalized,review,ifnull(job_id,''),company,context);
        PRAGMA user_version = 11;
    `);
    }
}

function initializeSections(db: DatabaseSync, version: number) {
    if (version < 0 || version > 3) {
        throw new Error("Unsupported career database version");
    }
    const legacy =
        version === 0 && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='career'").get();
    if (version === 0) {
        db.exec(schema);
    }
    if (version < 2) {
        db.exec(`CREATE TABLE contact_details (
        id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;`);
    }
    if (version < 3) {
        db.exec(`CREATE TABLE resume_review (
        id INTEGER PRIMARY KEY CHECK(id = 1), draft TEXT NOT NULL CHECK(json_valid(draft))
    ) STRICT;`);
    }
    createSections(db);
    if (version > 0) {
        migrateSections(db);
    }
    if (legacy) {
        const row = db.prepare("SELECT revision, data FROM career WHERE id = 1").get()!;
        const profile = migrateProfile({ ...JSON.parse(String(row.data)), revision: row.revision });
        const empty: CareerProfile = { revision: 0, experiences: [], facts: [], tags: [] };
        writeChanges(db, empty, profile);
        if (!isDeepStrictEqual(readProfile(db), profile)) {
            throw new Error("Career migration verification failed");
        }
        db.exec("DROP TABLE career");
    }
    readProfile(db);
    if (db.prepare("PRAGMA foreign_key_check").get()) {
        throw new Error("Invalid career links");
    }
    db.exec("PRAGMA user_version = 4");
}

function createSections(db: DatabaseSync) {
    const common = `id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, source_id TEXT,
        start_date TEXT NOT NULL, end_date TEXT NOT NULL`;
    db.exec(`
        CREATE TABLE work_experiences (${common}, position TEXT NOT NULL, company TEXT NOT NULL,
            location TEXT, summary TEXT) STRICT;
        CREATE TABLE projects (${common}, name TEXT NOT NULL, organization TEXT, role TEXT, url TEXT,
            description TEXT, keywords TEXT CHECK(json_valid(keywords)), work_id TEXT REFERENCES work_experiences(id) ON DELETE SET NULL) STRICT;
        CREATE TABLE education (${common}, degree TEXT NOT NULL, institution TEXT NOT NULL,
            location TEXT, area TEXT, score TEXT, courses TEXT CHECK(json_valid(courses))) STRICT;
        CREATE TABLE certifications (${common}, name TEXT NOT NULL, issuer TEXT NOT NULL, url TEXT) STRICT;
        CREATE TABLE highlights (
            id TEXT PRIMARY KEY,
            work_id TEXT REFERENCES work_experiences(id) ON DELETE CASCADE,
            project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
            content TEXT NOT NULL, source_type TEXT NOT NULL CHECK(source_type IN ('personal','resume','conversation','document')),
            source_reference TEXT NOT NULL, review_status TEXT NOT NULL CHECK(review_status IN ('unconfirmed','confirmed','disputed','rejected')),
            confirmed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
            source_id TEXT, keywords TEXT CHECK(json_valid(keywords)), sort_order INTEGER NOT NULL,
            starred INTEGER NOT NULL DEFAULT 0 CHECK(starred IN (0,1)),
            CHECK((work_id IS NULL) <> (project_id IS NULL)),
            CHECK((review_status = 'confirmed') = (confirmed_at IS NOT NULL))
        ) STRICT;
        CREATE INDEX highlights_work ON highlights(work_id);
        CREATE INDEX highlights_project ON highlights(project_id);
        ALTER TABLE tags ADD COLUMN category TEXT;
        CREATE TABLE highlight_tags (
            highlight_id TEXT NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
            tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            origin TEXT NOT NULL CHECK(origin IN ('user','agent')),
            status TEXT NOT NULL CHECK(status IN ('suggested','accepted','rejected')),
            PRIMARY KEY(highlight_id, tag_id)
        ) STRICT;
        CREATE INDEX highlights_by_tag ON highlight_tags(tag_id, status);
    `);
}

function migrateSections(db: DatabaseSync) {
    db.exec(`
        INSERT INTO work_experiences(id,sort_order,position,company,start_date,end_date)
            SELECT id,position,title,organization,start_date,end_date FROM
                (SELECT *,row_number() OVER (ORDER BY rowid) AS position FROM experiences)
                WHERE organization <> '';
        INSERT INTO projects(id,sort_order,name,start_date,end_date)
            SELECT id,position,title,start_date,end_date FROM
                (SELECT *,row_number() OVER (ORDER BY rowid) AS position FROM experiences)
                WHERE organization = '';
        INSERT INTO highlights(id,work_id,project_id,content,source_type,source_reference,review_status,confirmed_at,created_at,updated_at,sort_order)
            SELECT b.id,w.id,p.id,b.content,b.source_type,b.source_reference,b.review_status,b.confirmed_at,b.created_at,b.updated_at,b.rowid
            FROM bullets b LEFT JOIN work_experiences w ON w.id=b.experience_id LEFT JOIN projects p ON p.id=b.experience_id;
        INSERT INTO highlight_tags SELECT bullet_id, tag_id, origin, status FROM bullet_tags ORDER BY rowid;
        DROP TABLE bullet_tags;
        DROP TABLE bullets;
        DROP TABLE experiences;
    `);
}
