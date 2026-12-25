/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Materials
 */

import { z } from "zod";
import type { CareerProfile } from "@get-hired/career-profile";
import { confirmed } from "@get-hired/career-profile/evidence";
import { lines } from "@get-hired/career-profile/layout";
import { compose, versionSchema, type ResumeVersion } from "@get-hired/career-profile/resume";

const source = z.object({
    kind: z.enum(["work", "project", "education", "certification"]),
    owner: z.string(),
    confirmedAt: z.string(),
    id: z.string(),
    title: z.string(),
    organization: z.string().nullable(),
    start: z.string(),
    end: z.string(),
    statement: z.string(),
});
// Storage/IPC resource budget, independent of native and posted character limits.
export const documentBudget = 20000;
export const letterTarget = z.strictObject({
    kind: z.enum(["textarea", "file"]),
    label: z.string(),
    help: z.string(),
    limit: z.int().positive().max(documentBudget),
    nativeLimit: z.int().nonnegative().optional(),
    accept: z.string().optional(),
});
export type LetterTarget = z.infer<typeof letterTarget>;
export const letterSchema = z.strictObject({
    id: z.uuid(),
    target: letterTarget,
    context: z.string(),
    text: z.string().trim().min(1).max(documentBudget),
    passages: z.array(z.strictObject({ text: z.string(), sources: z.array(source) })),
    edited: z.boolean(),
});
export type Letter = z.infer<typeof letterSchema>;
export type DocumentKind = "letter" | "resume";
const revision = z.strictObject({
    id: z.uuid(),
    kind: z.enum(["letter", "resume"]),
    author: z.enum(["sol", "user"]),
    created: z.int(),
    version: z.int().positive(),
    parent: z.uuid().optional(),
    text: z.string(),
});
export type DocumentRevision = z.infer<typeof revision>;
export type StyleMemory = {
    id: string;
    kind: DocumentKind;
    instruction: string;
    scope: "job" | "company" | "shared";
    updated: number;
};
export type WritingEdit = {
    id: string;
    kind: DocumentKind;
    before: string;
    after: string;
    company: boolean;
    sameJob: boolean;
    sameCompany: boolean;
};
export type Retention = {
    edit: string;
    scope: StyleMemory["scope"] | "skip";
    instruction: string;
    lifetime: import("@get-hired/career-profile/answers").Lifetime;
};
export type DocumentMemory = {
    preferences: StyleMemory[];
    edits: WritingEdit[];
    used: Set<string>;
    decisions: Retention[];
};
export function sameTarget(a: LetterTarget, b: LetterTarget) {
    return (
        a.kind === b.kind &&
        a.label === b.label &&
        a.help === b.help &&
        a.accept === b.accept &&
        a.nativeLimit === b.nativeLimit &&
        a.limit === b.limit
    );
}
export function matchesTarget(observed: LetterTarget, classified: LetterTarget) {
    return sameTarget({ ...observed, limit: classified.limit }, classified) && classified.limit <= observed.limit;
}
export function eligibleLetter(letter: Letter | undefined, target: LetterTarget, context: string) {
    return (
        !!letter &&
        sameTarget(letter.target, target) &&
        letter.context === context &&
        letter.text.length <= target.limit
    );
}
const report = z.strictObject({
    strategy: z.string(),
    title: z.string(),
    selection: versionSchema,
    resume: z.string(),
    claims: z.array(z.strictObject({ wording: z.string(), sources: z.array(source).min(1) })),
    requirements: z.array(
        z.object({
            text: z.string(),
            required: z.boolean(),
            covered: z.boolean().nullable(),
            support: z.enum(["direct", "partial", "missing"]),
            question: z.string(),
            sources: z.array(source),
        }),
    ),
});
export function versionKey(selection: ResumeVersion) {
    return selection.id + ":" + selection.version;
}

export type Source = z.infer<typeof source>;
export type Report = z.infer<typeof report>;
export const applicationSchema = z.strictObject({
    channel: z.enum(["LinkedIn", "Indeed", "GitHub"]).optional(),
    id: z.string().regex(/^[a-f0-9]{64}$/),
    employer: z.string().max(300),
    host: z.string(),
    description: z.string().min(1).max(16000),
    url: z.string().optional(),
    location: z.string().optional(),
    report,
    letter: letterSchema.optional(),
    revisions: z.array(revision).optional(),
    answers: z.array(
        z.object({ key: z.string().optional(), question: z.string(), text: z.string(), sources: z.array(source) }),
    ),
});
export type Application = z.infer<typeof applicationSchema>;
export type JobSummary = { id: string; title: string; employer: string; host: string; stale?: boolean };

// Derive every displayed version from the same selection that is rendered.
export function resumeContent(selection: ResumeVersion, profile: CareerProfile) {
    const rows = lines(compose(selection, profile, {}));
    const facts = new Map(profile.facts.map((f) => [f.id, f]));
    const roles = new Map(profile.experiences.map((e) => [e.id, e]));
    const claims = rows.flatMap((row) => {
        if (!row.id) {
            return [];
        }
        const supporting = selection.rewrites?.find((e) => e.id === row.id)?.supporting ?? [];
        const sources = [row.id, ...supporting.map((s) => s.id)].map((id) => {
            const fact = facts.get(id)!;
            const { id: owner, kind, title, organization, start, end } = roles.get(fact.experienceId)!;
            return {
                id,
                kind,
                owner,
                confirmedAt: fact.confirmedAt!,
                title,
                organization: organization ?? null,
                start,
                end,
                statement: fact.statement,
            };
        });
        return [{ wording: row.text, sources }];
    });
    return {
        selection,
        claims,
        resume: rows
            .map((row) => [row.style === "bullet" ? "•" : "", row.label, row.text, row.right].filter(Boolean).join(" "))
            .join("\n"),
    };
}

export function applicationHistory(profile: CareerProfile, job?: Application) {
    const order = [
        ...new Set([
            ...(job?.report.claims.flatMap((c) => c.sources.map((s) => s.id)) ?? []),
            ...(job?.report.requirements.flatMap((r) => r.sources.map((s) => s.id)) ?? []),
        ]),
    ];
    const rank = (id: string) => (order.indexOf(id) < 0 ? Infinity : order.indexOf(id));
    const ranked = profile.facts.filter(confirmed).sort((a, b) => rank(a.id) - rank(b.id));
    return profile.experiences.flatMap((e) => {
        if (e.kind === "certification") {
            return [];
        }
        const statements = ranked.filter((f) => f.experienceId === e.id).map((f) => f.statement);
        return [
            {
                kind: e.kind,
                title: e.title,
                organization: e.organization,
                location: e.location,
                start: e.start,
                end: e.end,
                role: e.role,
                url: e.url,
                area: e.area,
                score: e.score,
                description: statements.length ? statements.join("\n") : (e.summary ?? ""),
            },
        ];
    });
}
export type HistoryEntry = ReturnType<typeof applicationHistory>[number];

export interface Posting extends JobSummary {
    description: string;
    url?: string | undefined;
    location?: string | undefined;
}
export type Materials = Application & { styles: StyleMemory[]; history: HistoryEntry[]; skills: string[] };
