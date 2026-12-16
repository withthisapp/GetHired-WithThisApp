/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Root
 * @description Records
 */

import { profileSchema, type CareerProfile } from "@get-hired/career-profile";
import { nameKey } from "@get-hired/career-tags";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

function groupBy<T, K>(rows: T[], key: (row: T) => K) {
    const groups = new Map<K, T[]>();
    for (const row of rows) {
        const id = key(row);
        const existing = groups.get(id);
        if (existing) existing.push(row);
        else groups.set(id, [row]);
    }
    return groups;
}

export function readRevision(db: DatabaseSync) {
    return Number(db.prepare("SELECT revision FROM profile WHERE id = 1").get()!.revision);
}

export function readProfile(db: DatabaseSync): CareerProfile {
    const revision = readRevision(db);
    const experiences = db.prepare(`SELECT id, title, organization, start_date AS start, end_date AS end
        FROM experiences ORDER BY rowid DESC`).all();
    const aliases = groupBy(db.prepare("SELECT tag_id, alias FROM tag_aliases ORDER BY rowid").all(), a => a.tag_id);
    const tags = db.prepare("SELECT id, name, type, description FROM tags ORDER BY rowid").all().map(t => ({
        ...t, aliases: aliases.get(t.id)?.map(a => a.alias) ?? [],
    }));
    const links = groupBy(db.prepare("SELECT bullet_id, tag_id, origin, status FROM bullet_tags ORDER BY rowid").all(),
        link => link.bullet_id);
    const facts = db.prepare(`SELECT id, experience_id AS experienceId, content AS statement, source_type, source_reference,
        review_status AS status, confirmed_at AS confirmedAt, created_at AS createdAt, updated_at AS updatedAt
        FROM bullets ORDER BY rowid`).all().map(({ source_type, source_reference, ...bullet }) => ({
        ...bullet, source: { type: source_type, reference: source_reference },
        tags: links.get(bullet.id)?.map(t => ({ tagId: t.tag_id, origin: t.origin, status: t.status })) ?? [],
    }));
    return profileSchema.parse({ revision, experiences, facts, tags });
}

function changes<T extends { id: string }>(before: T[], after: T[]) {
    const old = new Map(before.map(item => [item.id, item]));
    const changed = after.filter(item => !isDeepStrictEqual(item, old.get(item.id)));
    const ids = new Set(after.map(item => item.id));
    return { changed, removed: before.filter(item => !ids.has(item.id)) };
}

// Only touch changed rows and their dependent links. Preserve insertion order across restarts.
export function writeChanges(db: DatabaseSync, before: CareerProfile, after: CareerProfile) {
    const roles = changes(before.experiences, after.experiences);
    const tags = changes(before.tags, after.tags);
    const facts = changes(before.facts, after.facts);
    for (const role of roles.removed) db.prepare("DELETE FROM experiences WHERE id=?").run(role.id);
    for (const tag of tags.removed) db.prepare("DELETE FROM tags WHERE id=?").run(tag.id);
    for (const fact of facts.removed) db.prepare("DELETE FROM bullets WHERE id=?").run(fact.id);

    for (const role of roles.changed.reverse()) {
        db.prepare(`INSERT INTO experiences VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET title=excluded.title, organization=excluded.organization,
            start_date=excluded.start_date, end_date=excluded.end_date`)
            .run(role.id, role.title, role.organization, role.start, role.end);
    }
    for (const tag of tags.changed) {
        db.prepare(`INSERT INTO tags VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, normalized_name=excluded.normalized_name,
            type=excluded.type, description=excluded.description`)
            .run(tag.id, tag.name, nameKey(tag.name), tag.type, tag.description);
        db.prepare("DELETE FROM tag_aliases WHERE tag_id=?").run(tag.id);
        for (const alias of tag.aliases) {
            db.prepare("INSERT INTO tag_aliases VALUES (?, ?, ?)").run(tag.id, alias, nameKey(alias));
        }
    }
    for (const f of facts.changed) {
        db.prepare(`INSERT INTO bullets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET content=excluded.content, source_type=excluded.source_type,
            source_reference=excluded.source_reference, review_status=excluded.review_status,
            confirmed_at=excluded.confirmed_at, updated_at=excluded.updated_at`)
            .run(f.id, f.experienceId, f.statement, f.source.type, f.source.reference, f.status, f.confirmedAt, f.createdAt, f.updatedAt);
        db.prepare("DELETE FROM bullet_tags WHERE bullet_id=?").run(f.id);
        for (const t of f.tags) {
            db.prepare("INSERT INTO bullet_tags VALUES (?, ?, ?, ?)").run(f.id, t.tagId, t.origin, t.status);
        }
    }
    db.prepare("UPDATE profile SET revision=? WHERE id=1").run(after.revision);
}
