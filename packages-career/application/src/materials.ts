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
    id: z.string(),
    title: z.string(),
    organization: z.string().nullable(),
    start: z.string(),
    end: z.string(),
    statement: z.string(),
});
export const letterTarget = z.strictObject({
    kind: z.enum(["textarea", "file"]),
    label: z.string(),
    help: z.string(),
    limit: z.int().positive().max(5000),
});
export type LetterTarget = z.infer<typeof letterTarget>;
export const letterSchema = z.strictObject({
    id: z.uuid(),
    target: letterTarget,
    context: z.string(),
    text: z.string().trim().min(1).max(5000),
    passages: z.array(z.strictObject({ text: z.string(), sources: z.array(source) })),
    edited: z.boolean(),
});
export type Letter = z.infer<typeof letterSchema>;
export type WritingFeedback = { document: string; before: string; after: string };
const report = z.strictObject({
    strategy: z.string(),
    title: z.string(),
    selection: versionSchema,
    resume: z.string(),
    bullets: z.array(source),
    requirements: z.array(
        z.object({
            text: z.string(),
            required: z.boolean(),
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
    answers: z.array(
        z.object({ key: z.string().optional(), question: z.string(), text: z.string(), sources: z.array(source) }),
    ),
});
export type Application = z.infer<typeof applicationSchema>;
export type JobSummary = { id: string; title: string; employer: string; host: string; stale?: boolean };

// Derive every displayed version from the same selection that is rendered.
export function resumeContent(selection: ResumeVersion, profile: CareerProfile) {
    const rows = lines(compose(selection, profile, {}));
    const bullets = rows.flatMap((row) => {
        if (!row.id) {
            return [];
        }
        const fact = profile.facts.find((f) => f.id === row.id)!;
        const { title, organization, start, end } = profile.experiences.find((e) => e.id === fact.experienceId)!;
        return [{ id: fact.id, title, organization: organization ?? null, start, end, statement: fact.statement }];
    });
    return {
        selection,
        bullets,
        resume: rows
            .map((row) => [row.style === "bullet" ? "•" : "", row.label, row.text, row.right].filter(Boolean).join(" "))
            .join("\n"),
    };
}

export function applicationHistory(profile: CareerProfile, job?: Application) {
    const order = [
        ...new Set([
            ...(job?.report.selection.highlights ?? []),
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
export type Materials = Application & { history: HistoryEntry[]; skills: string[] };
