/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Import
 */

import { z } from "zod";
import { matchesTag, nameKey } from "@get-hired/career-tags";
import {
    contacts,
    hasHighlights,
    originId,
    searchTerms,
    detailsSchema,
    experienceFields,
    profileSchema,
    resolveTag,
    tagName,
    type CareerProfile,
    type Contact,
    type Details,
} from "./model.ts";

export const maxPages = 20;
export const folderLimit = 8;
export const folderCharacters = 80000;
export const reviewLimit = 16;

export const structuredFile = /\.(json|ya?ml)$/i;
export const documentFile = /\.(pdf|docx|md|markdown|txt|json|ya?ml)$/i;
export function documentLimit(file: string) {
    return structuredFile.test(file) ? folderCharacters : 40000;
}

export function excludedFolder(name: string, includeBuild: boolean) {
    return (
        /^(node_modules|coverage|vendor|__pycache__|cache|__MACOSX)$/i.test(name) ||
        (!includeBuild && /^(dist|build|target|out)$/i.test(name))
    );
}

const basename = z
    .string()
    .min(1)
    .max(255)
    .regex(/^[^/\\\x00-\x1f]+$/)
    .regex(documentFile);
// The source is a display label relative to the chosen folder, never a filesystem capability.
const filename = z
    .string()
    .max(420)
    .refine((value) => {
        const parts = value.split("/");
        if (parts.length === 1) {
            return basename.safeParse(value).success;
        }
        return (
            parts.every((p) => p && !p.startsWith(".") && !/[:\\\x00-\x1f]/.test(p)) &&
            basename.safeParse(parts.at(-1)).success
        );
    });
export const extractedDocumentSchema = z
    .strictObject({
        file: filename,
        pages: z.array(z.string()).min(1).max(maxPages),
    })
    .refine((doc) => doc.pages.some((page) => page.trim().length > 0));
export const documentSchema = extractedDocumentSchema.refine(
    (doc) => doc.pages.join("").length <= documentLimit(doc.file),
);
export type ResumeDocument = z.infer<typeof documentSchema>;

export const folderSchema = z
    .strictObject({
        previous: z.uuid().nullable(),
        documents: z.array(documentSchema).min(1).max(folderLimit),
    })
    .refine(({ documents }) => documents.reduce((sum, doc) => sum + doc.pages.join("").length, 0) <= folderCharacters);
export type FolderInput = z.infer<typeof folderSchema>;

const page = z.int().min(1).max(maxPages);
const bullet = z
    .strictObject({
        sourceId: originId.optional(),
        keywords: searchTerms.optional(),
        statement: z.string().trim().min(1).max(1500),
        page,
        tags: z.array(tagName).max(10),
        // Older pending reviews may still carry this field.
        alternate: z.literal(true).optional(),
    })
    .transform(({ alternate, ...values }) => values);
const role = z
    .strictObject({
        fields: experienceFields,
        page,
        quote: z.string().trim().min(1).max(400),
        bullets: z.array(bullet).max(200),
    })
    .refine((e) => hasHighlights(e.fields) || !e.bullets.length);
const sourceSchema = z.strictObject({
    id: z.uuid(),
    file: filename,
    fingerprint: z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
    skipped: z.int().nonnegative(),
    contacts: z
        .array(
            z.strictObject({
                field: z.enum(Object.keys(contacts) as Contact[]),
                value: z.string().trim().min(1).max(250),
                page,
            }),
        )
        .max(Object.keys(contacts).length),
    experiences: z.array(role).max(40),
    skills: z
        .array(z.strictObject({ tag: tagName, page, category: z.string().trim().min(1).max(150).optional() }))
        .max(80),
});
export type SourceDraft = z.infer<typeof sourceSchema>;
export const draftSchema = sourceSchema.extend({
    additional: z
        .array(sourceSchema)
        .max(reviewLimit - 1)
        .optional(),
    omitted: z.array(filename).max(64).optional(),
});
export type ResumeDraft = z.infer<typeof draftSchema>;
export function reviewSources(draft: ResumeDraft): SourceDraft[] {
    const { additional = [], omitted, ...first } = draft;
    return [first, ...additional];
}
export const decisionSchema = z.strictObject({
    id: z.uuid(),
    revision: z.int().nonnegative(),
    details: detailsSchema,
    selected: z
        .array(z.int().nonnegative())
        .min(1)
        .max(reviewLimit * 8200),
    starred: z
        .array(z.int().nonnegative())
        .max(reviewLimit * 8200)
        .optional(),
});
export interface Review {
    draft: ResumeDraft;
    profile: CareerProfile;
    details: Details;
}
export type ImportResult = { ok: true; review: Review | null } | { ok: false; message: string };
export type ReviewResult =
    { ok: true; profile: CareerProfile; details: Details } | { ok: false; reason: "conflict" | "unavailable" };
export type FolderGrant = { token: string; name: string };
export type DiscoveryEvent =
    | { kind: "activity"; message: string }
    | { kind: "extract"; ticket: string; files: { file: string; bytes: Uint8Array }[] };
export type DiscoveryAnswer = { ticket: string; documents: ResumeDocument[] };

export interface ResumeImportAPI {
    chooseFolder(): Promise<FolderGrant | null>;
    startDiscovery(
        token: string,
        previous: string | null,
        consent: "share-relative-names-and-document-text",
        includeBuild: boolean,
    ): Promise<ImportResult>;
    onDiscovery(receive: (event: DiscoveryEvent) => void): () => void;
    answerDiscovery(answer: DiscoveryAnswer): Promise<boolean>;
    pendingImport(): Promise<ImportResult>;
    importResume(input: ResumeDocument, mode: "local" | "send-preview-to-openai"): Promise<ImportResult>;
    reviewedDocuments(hashes: string[]): Promise<string[]>;
    reviewLocalFolder(input: FolderInput): Promise<ImportResult>;
    cancelImport(): void;
    discardImport(id: string): Promise<boolean>;
    confirmImport(decision: z.infer<typeof decisionSchema>): Promise<ReviewResult>;
}

type Item =
    | { kind: "contact"; contact: ResumeDraft["contacts"][number] }
    | { kind: "skill"; skill: ResumeDraft["skills"][number] }
    | { kind: "experience"; group: string; role: z.infer<typeof role>; bullet?: z.infer<typeof bullet> | undefined };
type Row = Item & { fingerprint?: string | undefined; file: string; duplicate: boolean; conflict?: string | undefined };
type Fields = z.infer<typeof experienceFields>;
const sameRole = (a: Fields, b: Fields) =>
    a.kind === b.kind &&
    nameKey(a.title) === nameKey(b.title) &&
    nameKey(a.organization ?? "") === nameKey(b.organization ?? "");
const sameDates = (a: Fields, b: Fields) => a.start === b.start && a.end === b.end;

// Both the reviewer and the transaction use this ordering. Submitted indices cannot introduce new claims.
export function reviewRows({ draft, profile, details }: Review) {
    const rows: Row[] = [];
    const seen = new Set<string>();
    const sources = reviewSources(draft);
    const importedContacts = sources.flatMap((s) => s.contacts);
    const roles = sources.flatMap((s) => s.experiences);
    for (const source of sources) {
        const { file, fingerprint } = source;
        for (const contact of source.contacts) {
            const { field, value } = contact;
            const old = details[field];
            const key = JSON.stringify([field, value]);
            const duplicate = old === value || seen.has(key);
            seen.add(key);
            const competing = importedContacts.some((c) => c.field === field && c.value !== value);
            let conflict;
            if (old && old !== value) {
                conflict = "Replaces " + old;
            } else if (competing && !duplicate) {
                conflict = "Different values found. Choose one.";
            } else {
                conflict = undefined;
            }
            rows.push({ kind: "contact", contact, file, fingerprint, duplicate, conflict });
        }
        for (const experience of source.experiences) {
            const { fields } = experience;
            const similar = profile.experiences.filter((e) => sameRole(e, fields));
            const existing = similar.find((e) => sameDates(e, fields));
            const different = roles.some((r) => sameRole(r.fields, fields) && !sameDates(r.fields, fields));
            const conflict =
                !existing && (similar.length || different) ? "Different dates. Adds a separate experience." : undefined;
            const group = JSON.stringify([
                fields.kind,
                nameKey(fields.title),
                nameKey(fields.organization ?? ""),
                fields.start,
                fields.end,
            ]);
            for (const point of experience.bullets.length ? experience.bullets : [undefined]) {
                const key = JSON.stringify([group, point && nameKey(point.statement)]);
                const duplicate =
                    seen.has(key) ||
                    (!!existing &&
                        (!point ||
                            profile.facts.some(
                                (f) =>
                                    f.experienceId === existing.id && nameKey(f.statement) === nameKey(point.statement),
                            )));
                seen.add(key);
                rows.push({
                    kind: "experience",
                    group,
                    role: experience,
                    bullet: point,
                    file,
                    fingerprint,
                    duplicate,
                    conflict,
                });
            }
        }
        for (const skill of source.skills) {
            const key = skill.tag.type + ":" + nameKey(skill.tag.name);
            const duplicate = seen.has(key) || profile.tags.some((t) => matchesTag(t, skill.tag));
            seen.add(key);
            rows.push({ kind: "skill", skill, file, fingerprint, duplicate });
        }
    }
    return rows;
}

export function applyReview(review: Review, selected: number[], starred: number[] = []) {
    const rows = reviewRows(review);
    const profile = structuredClone(review.profile);
    const details = { ...review.details };
    const now = new Date().toISOString();
    const chosen = new Set<Contact>();
    const fingerprints = new Set<string>();
    const stars = new Set(starred);
    for (const index of new Set(selected)) {
        const row = rows[index];
        if (!row || row.duplicate) {
            throw new Error("Invalid review selection");
        }
        if (row.fingerprint) {
            fingerprints.add(row.fingerprint);
        }
        if (row.kind === "contact") {
            if (chosen.has(row.contact.field)) {
                throw new Error("Choose one value per contact field");
            }
            chosen.add(row.contact.field);
            details[row.contact.field] = row.contact.value;
        } else if (row.kind === "skill") {
            const id = resolveTag(profile.tags, row.skill.tag);
            if (row.skill.category) {
                profile.tags.find((t) => t.id === id)!.category = row.skill.category;
            }
        } else {
            const { fields } = row.role;
            let owner = profile.experiences.find((e) => sameRole(e, fields) && sameDates(e, fields));
            if (!owner) {
                owner = { ...fields, id: crypto.randomUUID() };
                profile.experiences.push(owner);
            }
            if (!row.bullet) {
                continue;
            }
            const { statement, page: pageNumber, tags, ...metadata } = row.bullet;
            const tagIds = new Set(tags.map((t) => resolveTag(profile.tags, t)));
            profile.facts.push({
                id: crypto.randomUUID(),
                experienceId: owner.id,
                statement,
                ...metadata,
                ...(stars.has(index) && { starred: true as const }),
                tags: Array.from(tagIds, (tagId) => ({ tagId, origin: "agent", status: "accepted" })),
                source: { type: row.fingerprint ? "document" : "resume", reference: sourceLabel(row.file, pageNumber) },
                status: "confirmed",
                confirmedAt: now,
                createdAt: now,
                updatedAt: now,
            });
        }
    }
    const added = profile.experiences.splice(review.profile.experiences.length);
    profile.experiences.unshift(...added);
    if (selected.some((i) => rows[i]!.kind !== "contact")) {
        profile.revision++;
    }
    return {
        profile: profileSchema.parse(profile),
        details: detailsSchema.parse(details),
        fingerprints: [...fingerprints],
    };
}

export function sourceLabel(file: string, pageNumber: number) {
    return /\.pdf$/i.test(file) ? file + " · p. " + pageNumber : file;
}
