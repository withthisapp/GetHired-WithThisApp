/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Model
 */

import { z } from "zod";
import {
    displayName,
    matchesTag,
    nameKey,
    nameLimit,
    splitTags,
    tagLimit,
    tagTypes,
    type TagName,
} from "@get-hired/career-tags";

export * from "./details.ts";

const idSchema = z.uuid();
const revision = z.int().nonnegative();
const timestamp = z.iso.datetime();
const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const label = z.string().trim().min(1).max(150);

export const entryKinds = ["work", "project", "education", "certification"] as const;
export type EntryKind = (typeof entryKinds)[number];
export const entryLabels = { work: "Work", project: "Project", education: "Education", certification: "Certification" };
export const originId = z.string().trim().min(1).max(250);
const entry = z
    .strictObject({
        kind: z.enum(entryKinds).optional(),
        sourceId: originId.optional(),
        location: label.optional(),
        summary: z.string().trim().max(2000).optional(),
        url: z
            .url({ protocol: /^https?$/ })
            .max(1000)
            .optional(),
        role: label.optional(),
        workId: idSchema.optional(),
        keywords: z.array(label).max(50).optional(),
        area: label.optional(),
        score: label.optional(),
        courses: z.array(z.string().trim().max(500)).max(50).optional(),
        title: label,
        organization: label.nullable(),
        start: month.or(z.literal("")),
        end: month.or(z.literal("")).or(z.literal("present")),
    })
    .refine(({ start, end }) => !end || !start || end === "present" || end >= start, {
        error: "End month must be on or after the start month.",
        path: ["end"],
    });

// Older saved reviews do not carry an explicit section.
function section<T extends z.infer<typeof entry>>(e: T) {
    return { ...e, kind: e.kind ?? (e.organization === null ? "project" : "work") } as T & { kind: EntryKind };
}
function validEntry(e: z.infer<typeof entry> & { kind: EntryKind }) {
    if (e.organization === null && e.kind !== "project") {
        return false;
    }
    if (e.kind !== "project" && (e.workId || e.role || e.keywords)) {
        return false;
    }
    if (e.kind !== "education" && (e.area || e.score || e.courses)) {
        return false;
    }
    if (e.location && e.kind !== "work" && e.kind !== "education") {
        return false;
    }
    if (e.url && e.kind !== "project" && e.kind !== "certification") {
        return false;
    }
    return !e.summary || hasHighlights(e);
}
export const experienceFields = entry.transform(section).refine(validEntry);
export function hasHighlights(e: { kind: EntryKind }) {
    return e.kind === "work" || e.kind === "project";
}

const nameSchema = z
    .string()
    .refine((value) => splitTags(value).length === 1)
    .transform(displayName)
    .pipe(z.string().min(1).max(nameLimit));
const typeSchema = z.enum(tagTypes);
const kindSchema = z.enum([...tagTypes, "unclassified"]);
export const tagName = z.strictObject({ name: nameSchema, type: typeSchema });
const tagFields = tagName.extend({
    category: label.optional(),
    aliases: z.array(nameSchema).max(tagLimit),
    description: z.string().trim().max(500),
});
const tagSchema = tagFields.extend({ id: idSchema, type: kindSchema });
const linkSchema = z.strictObject({
    tagId: idSchema,
    origin: z.enum(["user", "agent"]),
    status: z.enum(["suggested", "accepted", "rejected"]),
});
export const searchTerms = z.array(label).max(50);
const factFields = z.strictObject({
    keywords: searchTerms.optional(),
    sourceId: originId.optional(),
    statement: z.string().trim().min(1).max(1500),
    tags: z.array(tagName).max(tagLimit),
    source: z
        .strictObject({
            type: z.enum(["personal", "resume", "conversation", "document"]),
            reference: z.string().trim().max(500),
        })
        .refine((s) => s.type === "personal" || s.reference.length > 0),
});

const status = z.enum(["unconfirmed", "confirmed", "disputed", "rejected"]);
const experience = entry.safeExtend({ id: idSchema }).transform(section).refine(validEntry);
const recordSchema = factFields.omit({ tags: true }).extend({
    id: idSchema,
    experienceId: idSchema,
    starred: z.literal(true).optional(),
    status,
    confirmedAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
});
const factSchema = recordSchema
    .extend({ tags: z.array(linkSchema) })
    .refine((f) => (f.status === "confirmed") === (f.confirmedAt !== null));

export const profileSchema = z
    .strictObject({
        revision,
        experiences: z.array(experience),
        facts: z.array(factSchema),
        tags: z.array(tagSchema),
    })
    .refine((profile) => {
        const owners = new Map(profile.experiences.map((e) => [e.id, e]));
        const ids = new Set(profile.tags.map((t) => t.id));
        const keys = profile.tags.flatMap((t) => [t.name, ...t.aliases].map((word) => t.type + ":" + nameKey(word)));
        return (
            ids.size === profile.tags.length &&
            new Set(keys).size === keys.length &&
            owners.size === profile.experiences.length &&
            new Set(profile.facts.map((f) => f.id)).size === profile.facts.length &&
            profile.experiences.every((e) => !e.workId || owners.get(e.workId)?.kind === "work") &&
            profile.facts.every(
                (f) =>
                    owners.has(f.experienceId) &&
                    hasHighlights(owners.get(f.experienceId)!) &&
                    f.tags.every((t) => ids.has(t.tagId)) &&
                    new Set(f.tags.map((t) => t.tagId)).size === f.tags.length,
            )
        );
    });

export type CareerTag = z.infer<typeof tagSchema>;
export type TagLink = z.infer<typeof linkSchema>;

export function resolveTag(tags: CareerTag[], input: TagName) {
    let tag = tags.find((t) => matchesTag(t, input));
    if (!tag) {
        tag = { ...input, id: crypto.randomUUID(), aliases: [], description: "" };
        tags.push(tag);
    }
    return tag.id;
}

// Both historical formats are accepted only during the SQLite migration.
export function migrateProfile(input: unknown): CareerProfile {
    const old = z
        .strictObject({
            revision,
            experiences: z.array(experience),
            facts: z.array(
                z.union([
                    recordSchema.extend({ keywords: z.array(nameSchema).max(tagLimit) }),
                    recordSchema
                        .extend({ category: z.enum(["contribution", "outcome", "skill"]) })
                        .transform(({ category, ...values }) => ({ ...values, keywords: [] as string[] })),
                ]),
            ),
        })
        .parse(input);
    const tags: CareerTag[] = [];
    const facts = old.facts.map(({ keywords, ...values }) => {
        const ids = new Set(keywords.map((name) => resolveTag(tags, { type: "unclassified", name })));
        return { ...values, tags: [...ids].map((tagId) => ({ tagId, origin: "user", status: "accepted" })) };
    });
    return profileSchema.parse({ ...old, facts, tags });
}

const changeSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("addTag"), fields: tagFields }),
    z.strictObject({ action: z.literal("editTag"), id: idSchema, fields: tagFields }),
    z.strictObject({ action: z.literal("deleteTag"), id: idSchema }),
    z.strictObject({ action: z.literal("suggestTag"), id: idSchema, tag: tagName }),
    z.strictObject({
        action: z.literal("reviewTag"),
        id: idSchema,
        tagId: idSchema,
        status: z.enum(["accepted", "rejected"]),
    }),
    z.strictObject({ action: z.literal("addExperience"), fields: experienceFields }),
    z.strictObject({ action: z.literal("editExperience"), id: idSchema, fields: experienceFields }),
    z.strictObject({ action: z.literal("deleteExperience"), id: idSchema }),
    z.strictObject({ action: z.literal("addFact"), experienceId: idSchema, fields: factFields }),
    z.strictObject({ action: z.literal("editFact"), id: idSchema, fields: factFields }),
    z.strictObject({ action: z.literal("starFact"), id: idSchema, starred: z.boolean() }),
    z.strictObject({ action: z.literal("reviewFact"), id: idSchema, status }),
    z.strictObject({ action: z.literal("deleteFact"), id: idSchema }),
]);

export const updateSchema = z.strictObject({ revision, change: changeSchema });
export type CareerProfile = z.infer<typeof profileSchema>;
export type Experience = z.infer<typeof experience>;
export type CareerFact = z.infer<typeof factSchema>;
export type CareerChange = z.infer<typeof changeSchema>;
export type CareerUpdate = z.infer<typeof updateSchema>;
export type CareerResult =
    | { ok: true; profile: CareerProfile }
    | { ok: false; reason: "conflict" | "duplicateTag" | "invalid" | "unavailable" };

export type ProfileQuestion = {
    kind:
        | "first"
        | "dates"
        | "timeline"
        | "contribution"
        | "review"
        | "disputed"
        | "metrics"
        | "duplicate"
        | "ownership"
        | "outcome"
        | "conflict";
    target: string;
    other?: string | undefined;
};

export const questionLimit = 20;
export const profileCheckSchema = z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("local"), revision }),
    z.strictObject({
        mode: z.literal("send-selected-bullets-to-openai"),
        revision,
        selected: z
            .array(z.strictObject({ id: idSchema, statement: factFields.shape.statement }))
            .min(1)
            .max(questionLimit),
    }),
]);
export type ProfileCheck = z.infer<typeof profileCheckSchema>;
export type ProfileCheckResult = { ok: true; questions: ProfileQuestion[] } | { ok: false; message: string };

export function chatEntry({ kind, title, organization, start, end, summary }: Omit<Experience, "id">) {
    return { kind, title, organization, start, end, summary: summary ?? "" };
}

export function conversationBullet(
    profile: CareerProfile,
    experienceId: string,
    statement: string,
    fact?: CareerFact,
): CareerChange {
    if (!fact) {
        return {
            action: "addFact",
            experienceId,
            fields: {
                statement,
                tags: [],
                source: { type: "conversation", reference: "Profile Agent" },
            },
        };
    }
    const tags = profile.tags.flatMap(({ id, name, type }) =>
        type !== "unclassified" && fact.tags.some((link) => link.tagId === id && link.status === "accepted")
            ? [{ name, type }]
            : [],
    );
    return { action: "editFact", id: fact.id, fields: { statement, source: fact.source, tags } };
}

const chatText = z.string().trim().min(1).max(4000);
export const profileChatSchema = z.strictObject({
    revision,
    message: chatText,
    history: z
        .array(
            z.strictObject({
                message: chatText,
                reply: chatText,
                suggestions: z.string().max(5000),
            }),
        )
        .max(5),
});
export type ProfileChat = z.infer<typeof profileChatSchema>;
export type ProfileReply =
    | {
          ok: true;
          reply: string;
          changes: CareerChange[];
          reviewed?: { entries: number; totalEntries: number; bullets: number; totalBullets: number } | undefined;
      }
    | { ok: false; message: string };

export class DuplicateTag extends Error {}

// Only an explicit review can confirm a statement. A correction never inherits approval.
export function applyChange(current: CareerProfile, change: CareerChange): CareerProfile {
    const now = new Date().toISOString();
    const profile = structuredClone(current);
    const reset = { status: "unconfirmed", confirmedAt: null, updatedAt: now } as const;
    function find<T extends { id: string }>(records: T[], id: string) {
        const item = records.find((record) => record.id === id);
        if (!item) {
            throw new Error("Unknown career record");
        }
        return item;
    }
    function assignTags(inputs: TagName[], previous: TagLink[] = []) {
        const selected = new Set(inputs.map((input) => resolveTag(profile.tags, input)));
        const links: TagLink[] = [];
        for (const link of previous) {
            const tag = find(profile.tags, link.tagId);
            if (tag.type === "unclassified") {
                links.push(link);
            } else if (selected.delete(link.tagId)) {
                links.push({ ...link, status: "accepted" });
            } else if (link.origin === "agent") {
                links.push(link.status === "accepted" ? { ...link, status: "rejected" } : link);
            }
        }
        for (const tagId of selected) {
            links.push({ tagId, origin: "user", status: "accepted" });
        }
        return links;
    }
    switch (change.action) {
        case "addTag":
        case "editTag": {
            const id = change.action === "addTag" ? crypto.randomUUID() : change.id;
            const { type, name, aliases } = change.fields;
            const keys = [name, ...aliases].map(nameKey);
            if (
                new Set(keys).size !== keys.length ||
                profile.tags.some(
                    (t) =>
                        t.id !== id &&
                        t.type === type &&
                        [t.name, ...t.aliases].some((word) => keys.includes(nameKey(word))),
                )
            ) {
                throw new DuplicateTag();
            }
            const next = { id, ...change.fields };
            if (change.action === "addTag") {
                profile.tags.push(next);
            } else {
                profile.tags[profile.tags.indexOf(find(profile.tags, id))] = next;
            }
            break;
        }
        case "deleteTag":
            find(profile.tags, change.id);
            profile.tags = profile.tags.filter((t) => t.id !== change.id);
            for (const fact of profile.facts) {
                fact.tags = fact.tags.filter((t) => t.tagId !== change.id);
            }
            break;
        case "suggestTag": {
            const fact = find(profile.facts, change.id);
            const tagId = resolveTag(profile.tags, change.tag);
            if (!fact.tags.some((t) => t.tagId === tagId)) {
                fact.tags.push({ tagId, origin: "agent", status: "suggested" });
            }
            break;
        }
        case "reviewTag": {
            const fact = find(profile.facts, change.id);
            const link = fact.tags.find((t) => t.tagId === change.tagId && t.status === "suggested");
            if (!link) {
                throw new Error("Unknown suggestion");
            }
            link.status = change.status;
            break;
        }
        case "addExperience":
            profile.experiences.unshift({ ...change.fields, id: crypto.randomUUID() });
            break;
        case "editExperience": {
            const item = find(profile.experiences, change.id);
            const next = { ...change.fields, id: change.id };
            if (JSON.stringify(item) === JSON.stringify(next)) {
                break;
            }
            profile.experiences[profile.experiences.indexOf(item)] = next;
            for (const fact of profile.facts) {
                if (fact.experienceId === change.id && fact.status === "confirmed") {
                    Object.assign(fact, reset);
                }
            }
            break;
        }
        case "deleteExperience":
            find(profile.experiences, change.id);
            profile.experiences = profile.experiences.filter((e) => e.id !== change.id);
            for (const e of profile.experiences) {
                if (e.workId === change.id) {
                    delete e.workId;
                }
            }
            profile.facts = profile.facts.filter((f) => f.experienceId !== change.id);
            break;
        case "addFact":
            find(profile.experiences, change.experienceId);
            profile.facts.push({
                ...change.fields,
                tags: assignTags(change.fields.tags),
                id: crypto.randomUUID(),
                experienceId: change.experienceId,
                createdAt: now,
                ...reset,
            });
            break;
        case "editFact": {
            const item = find(profile.facts, change.id);
            const { statement, source } = change.fields;
            const tags = assignTags(change.fields.tags, item.tags);
            if (
                item.statement !== statement ||
                item.source.type !== source.type ||
                item.source.reference !== source.reference
            ) {
                Object.assign(item, { statement, source, tags }, reset);
            } else if (
                tags.length !== item.tags.length ||
                tags.some((t, i) => t.tagId !== item.tags[i]?.tagId || t.status !== item.tags[i].status)
            ) {
                // Tags help retrieve a statement and never change its review status.
                Object.assign(item, { tags, updatedAt: now });
            }
            break;
        }
        case "starFact": {
            const item = find(profile.facts, change.id);
            if (change.starred) {
                item.starred = true;
            } else {
                delete item.starred;
            }
            item.updatedAt = now;
            break;
        }
        case "reviewFact":
            Object.assign(find(profile.facts, change.id), {
                status: change.status,
                updatedAt: now,
                confirmedAt: change.status === "confirmed" ? now : null,
            });
            break;
        case "deleteFact":
            find(profile.facts, change.id);
            profile.facts = profile.facts.filter((f) => f.id !== change.id);
            break;
    }
    profile.revision++;
    return profileSchema.parse(profile);
}
