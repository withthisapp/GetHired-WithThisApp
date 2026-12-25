/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Schema
 */

import type { DatabaseSync } from "node:sqlite";

export const careerSchemaVersion = 15;

export function initialize(db: DatabaseSync) {
    const version = db.prepare("PRAGMA user_version").get()!.user_version;
    if (version === careerSchemaVersion) {
        return;
    }
    if (version !== 0 || db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()) {
        throw new Error("Unsupported career database version");
    }
    const common = `id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, source_id TEXT,
        start_date TEXT NOT NULL, end_date TEXT NOT NULL`;
    db.exec(`
        CREATE TABLE profile (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            revision INTEGER NOT NULL CHECK(revision >= 0)
        ) STRICT;
        INSERT INTO profile VALUES (1, 0);
        CREATE TABLE tags (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('technology','skill','competency')),
            description TEXT NOT NULL, category TEXT,
            UNIQUE(type, normalized_name)
        ) STRICT;
        CREATE TABLE tag_aliases (
            tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            alias TEXT NOT NULL, normalized_alias TEXT NOT NULL,
            PRIMARY KEY(tag_id, normalized_alias)
        ) STRICT;
        CREATE INDEX alias_lookup ON tag_aliases(normalized_alias);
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
        CREATE TABLE highlight_tags (
            highlight_id TEXT NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
            tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            origin TEXT NOT NULL CHECK(origin IN ('user','agent')),
            status TEXT NOT NULL CHECK(status IN ('suggested','accepted','rejected')),
            PRIMARY KEY(highlight_id, tag_id)
        ) STRICT;
        CREATE INDEX highlights_by_tag ON highlight_tags(tag_id, status);
        CREATE TABLE contact_details (
            id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL CHECK(json_valid(data))
        ) STRICT;
        CREATE TABLE resume_review (
            id INTEGER PRIMARY KEY CHECK(id = 1), draft TEXT NOT NULL CHECK(json_valid(draft))
        ) STRICT;
        CREATE TABLE resume_preferences (
            id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL CHECK(json_valid(data))
        ) STRICT;
        CREATE TABLE jobs (
            id TEXT PRIMARY KEY, host TEXT NOT NULL, employer TEXT NOT NULL,
            title TEXT NOT NULL, description TEXT NOT NULL, updated INTEGER NOT NULL,
            url TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT ''
        ) STRICT;
        CREATE TABLE documents (
            id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('resume','letter')),
            job TEXT UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
            head INTEGER NOT NULL, current INTEGER NOT NULL DEFAULT 1,
            CHECK((kind='letter')=(job IS NOT NULL))
        ) STRICT;
        CREATE TABLE document_revisions (
            id TEXT PRIMARY KEY, document TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            version INTEGER NOT NULL, parent TEXT, author TEXT NOT NULL CHECK(author IN ('sol','user')),
            created INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), body TEXT NOT NULL,
            dependencies TEXT NOT NULL CHECK(json_valid(dependencies)), learn INTEGER NOT NULL,
            source_job TEXT REFERENCES jobs(id) ON DELETE SET NULL, UNIQUE(document,version)
        ) STRICT;
        CREATE TABLE applications (
            id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
            resume_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
            data TEXT NOT NULL CHECK(json_valid(data))
        ) STRICT;
        CREATE INDEX jobs_by_updated ON jobs(updated DESC);
        CREATE TABLE agent_memory (
            kind TEXT NOT NULL DEFAULT 'answer' CHECK(kind IN ('answer','resume','letter')),
            origin TEXT REFERENCES jobs(id) ON DELETE CASCADE,
            id TEXT PRIMARY KEY, question TEXT NOT NULL, normalized TEXT NOT NULL, answer TEXT NOT NULL,
            review INTEGER NOT NULL CHECK(review IN (0,1)), job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
            updated INTEGER NOT NULL, company TEXT NOT NULL DEFAULT '', context TEXT NOT NULL DEFAULT '',
            meaning TEXT NOT NULL CHECK(json_valid(meaning)),
            source TEXT NOT NULL CHECK(source IN ('site','panel','review')),
            lifetime TEXT NOT NULL CHECK(lifetime IN ('30','90','365','always')), proposed TEXT
        ) STRICT;
        CREATE UNIQUE INDEX answer_scope ON agent_memory(kind,normalized,review,ifnull(job_id,''),company,context);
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
        PRAGMA user_version = ${careerSchemaVersion};
    `);
}
