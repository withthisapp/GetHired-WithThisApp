/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Records
 */

import { reconcile } from "./revisions.ts";
import { profileSchema, type CareerProfile } from "@get-hired/career-profile";
import { nameKey } from "@get-hired/career-tags";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

const sections = {
    work: {
        table: "work_experiences",
        columns: { title: "position", organization: "company", location: "location", summary: "summary" },
    },
    project: {
        table: "projects",
        columns: {
            title: "name",
            organization: "organization",
            role: "role",
            url: "url",
            summary: "description",
            keywords: "keywords",
            workId: "work_id",
        },
    },
    education: {
        table: "education",
        columns: {
            title: "degree",
            organization: "institution",
            location: "location",
            area: "area",
            score: "score",
            courses: "courses",
        },
    },
    certification: { table: "certifications", columns: { title: "name", organization: "issuer", url: "url" } },
} as const;

function groupBy<T, K>(rows: T[], key: (row: T) => K) {
    const groups = new Map<K, T[]>();
    for (const row of rows) {
        const id = key(row);
        const existing = groups.get(id);
        if (existing) {
            existing.push(row);
        } else {
            groups.set(id, [row]);
        }
    }
    return groups;
}

export function readRevision(db: DatabaseSync) {
    return Number(db.prepare("SELECT revision FROM profile WHERE id = 1").get()!.revision);
}

export function readProfile(db: DatabaseSync): CareerProfile {
    const revision = readRevision(db);
    const experiences = Object.entries(sections)
        .flatMap(([kind, section]) => {
            const columns = Object.values(section.columns).join(", ");
            return db
                .prepare(
                    `SELECT id,sort_order,start_date AS start,end_date AS end,source_id,${columns} FROM ${section.table}`,
                )
                .all()
                .map((row) => {
                    const fields: Record<string, unknown> = {};
                    for (const [field, column] of Object.entries(section.columns)) {
                        const value = row[column];
                        if (value !== null || field === "organization") {
                            fields[field] =
                                value && (field === "keywords" || field === "courses")
                                    ? JSON.parse(String(value))
                                    : value;
                        }
                    }
                    return {
                        id: row.id,
                        kind,
                        start: row.start,
                        end: row.end,
                        ...fields,
                        ...(row.source_id ? { sourceId: row.source_id } : {}),
                        order: Number(row.sort_order),
                    };
                });
        })
        .sort((a, b) => b.order - a.order)
        .map(({ order, ...e }) => e);
    const aliases = groupBy(db.prepare("SELECT tag_id, alias FROM tag_aliases ORDER BY rowid").all(), (a) => a.tag_id);
    const tags = db
        .prepare("SELECT id, name, type, description, category FROM tags ORDER BY rowid")
        .all()
        .map(({ category, ...t }) => ({
            ...t,
            ...(category ? { category } : {}),
            aliases: aliases.get(t.id)?.map((a) => a.alias) ?? [],
        }));
    const links = groupBy(
        db.prepare("SELECT highlight_id AS bullet_id, tag_id, origin, status FROM highlight_tags ORDER BY rowid").all(),
        (link) => link.bullet_id,
    );
    const facts = db
        .prepare(
            `SELECT id, COALESCE(work_id,project_id) AS experienceId, content AS statement, source_type, source_reference, starred, source_id, keywords,
        review_status AS status, confirmed_at AS confirmedAt, created_at AS createdAt, updated_at AS updatedAt
        FROM highlights ORDER BY sort_order`,
        )
        .all()
        .map(({ source_type, source_reference, source_id, starred, keywords, ...bullet }) => ({
            ...(source_id ? { sourceId: source_id } : {}),
            ...(starred ? { starred: true } : {}),
            ...(keywords ? { keywords: JSON.parse(String(keywords)) } : {}),
            ...bullet,
            source: { type: source_type, reference: source_reference },
            tags: links.get(bullet.id)?.map((t) => ({ tagId: t.tag_id, origin: t.origin, status: t.status })) ?? [],
        }));
    return profileSchema.parse({ revision, experiences, facts, tags });
}

function changes<T extends { id: string }>(before: T[], after: T[]) {
    const old = new Map(before.map((item) => [item.id, item]));
    const changed = after.filter((item) => !isDeepStrictEqual(item, old.get(item.id)));
    const ids = new Set(after.map((item) => item.id));
    return { changed, removed: before.filter((item) => !ids.has(item.id)) };
}

// Only touch changed rows and their dependent links. Preserve insertion order across restarts.
export function writeChanges(db: DatabaseSync, before: CareerProfile, after: CareerProfile) {
    const tags = changes(before.tags, after.tags);
    const facts = changes(before.facts, after.facts);
    const old = new Map(before.experiences.map((e, i) => [e.id, { entry: e, order: before.experiences.length - i }]));
    const owners = new Map(after.experiences.map((e) => [e.id, e.kind]));
    const moved = new Set(
        before.experiences.filter((e) => owners.has(e.id) && owners.get(e.id) !== e.kind).map((e) => e.id),
    );
    for (const tag of tags.removed) {
        db.prepare("DELETE FROM tags WHERE id=?").run(tag.id);
    }
    for (const fact of facts.removed) {
        db.prepare("DELETE FROM highlights WHERE id=?").run(fact.id);
    }

    db.exec("PRAGMA defer_foreign_keys = ON");
    for (const [index, role] of after.experiences.entries()) {
        const order = after.experiences.length - index;
        const previous = old.get(role.id);
        if (previous?.order === order && isDeepStrictEqual(previous.entry, role)) {
            continue;
        }
        const { table, columns } = sections[role.kind];
        const names = ["sort_order", "start_date", "end_date", "source_id", ...Object.values(columns)];
        const values = Object.keys(columns).map((key) => {
            const value = role[key as keyof typeof role];
            return Array.isArray(value) ? JSON.stringify(value) : (value ?? null);
        });
        db.prepare(
            `INSERT INTO ${table}(id,${names.join(",")}) VALUES (?,${names.map(() => "?").join(",")})
            ON CONFLICT(id) DO UPDATE SET ${names.map((n) => n + "=excluded." + n).join(",")}`,
        ).run(role.id, order, role.start, role.end, role.sourceId ?? null, ...values);
    }
    for (const tag of tags.changed) {
        db.prepare(
            `INSERT INTO tags VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, normalized_name=excluded.normalized_name,
            type=excluded.type, description=excluded.description, category=excluded.category`,
        ).run(tag.id, tag.name, nameKey(tag.name), tag.type, tag.description, tag.category ?? null);
        db.prepare("DELETE FROM tag_aliases WHERE tag_id=?").run(tag.id);
        for (const alias of tag.aliases) {
            db.prepare("INSERT INTO tag_aliases VALUES (?, ?, ?)").run(tag.id, alias, nameKey(alias));
        }
    }
    let order = Number(db.prepare("SELECT COALESCE(MAX(sort_order),0) AS n FROM highlights").get()!.n);
    const changed = new Set(facts.changed);
    for (const f of after.facts) {
        if (!changed.has(f) && !moved.has(f.experienceId)) {
            continue;
        }
        const project = owners.get(f.experienceId) === "project";
        db.prepare(
            `INSERT INTO highlights VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET work_id=excluded.work_id, project_id=excluded.project_id,
            content=excluded.content, source_type=excluded.source_type, source_reference=excluded.source_reference,
            review_status=excluded.review_status, confirmed_at=excluded.confirmed_at, updated_at=excluded.updated_at,
            keywords=excluded.keywords, starred=excluded.starred, source_id=excluded.source_id`,
        ).run(
            f.id,
            project ? null : f.experienceId,
            project ? f.experienceId : null,
            f.statement,
            f.source.type,
            f.source.reference,
            f.status,
            f.confirmedAt,
            f.createdAt,
            f.updatedAt,
            f.sourceId ?? null,
            f.keywords ? JSON.stringify(f.keywords) : null,
            ++order,
            f.starred ? 1 : 0,
        );
        db.prepare("DELETE FROM highlight_tags WHERE highlight_id=?").run(f.id);
        for (const t of f.tags) {
            db.prepare("INSERT INTO highlight_tags VALUES (?, ?, ?, ?)").run(f.id, t.tagId, t.origin, t.status);
        }
    }
    for (const e of before.experiences) {
        if (owners.get(e.id) !== e.kind) {
            db.prepare("DELETE FROM " + sections[e.kind].table + " WHERE id=?").run(e.id);
        }
    }
    reconcile(db, before, after);
    db.prepare("UPDATE profile SET revision=? WHERE id=1").run(after.revision);
}
