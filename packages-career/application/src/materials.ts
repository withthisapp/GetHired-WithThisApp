/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Materials
 */

import { z } from "zod";
import type { CareerProfile } from "@get-hired/career-profile";
import { confirmed } from "@get-hired/career-profile/evidence";
import { versionSchema } from "@get-hired/career-profile/resume";

const source = z.object({
    id: z.string(),
    title: z.string(),
    organization: z.string().nullable(),
    start: z.string(),
    end: z.string(),
    statement: z.string(),
});
const report = z.object({
    highlights: z
        .array(z.object({ id: z.string(), fit: z.enum(["core", "supporting"]), outcome: z.string() }))
        .optional(),
    ranking: z.array(z.string()),
    title: z.string(),
    selection: versionSchema,
    resume: z.string(),
    bullets: z.array(source),
    requirements: z.array(
        z.object({
            text: z.string(),
            required: z.boolean(),
            question: z.string(),
            sources: z.array(source),
        }),
    ),
});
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
    answers: z.array(
        z.object({ key: z.string().optional(), question: z.string(), text: z.string(), sources: z.array(source) }),
    ),
});
export type Application = z.infer<typeof applicationSchema>;
export type JobSummary = { id: string; title: string; employer: string; host: string; stale?: boolean };

// The resume limits presentation, never eligibility for an employment row.
// Use the agent's citations first, then match the job against each owner's
// remaining confirmed statements. Only the order changes, never the facts.
export function applicationHistory(profile: CareerProfile, job?: Application) {
    const selected = new Set(job?.report.selection.highlights);
    const cited = new Set(job?.report.requirements.flatMap((r) => r.sources.map((s) => s.id)));
    const order = job?.report.ranking ?? [];
    const ranking = new Map(order.map((id, i) => [id, order.length - i]));
    const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\d+#.]{3,}/gu) ?? []);
    const terms = words(job?.description ?? "");
    const ranked = profile.facts
        .filter(confirmed)
        .map((f) => {
            const getEvidenceScore = () => {
                if (selected.has(f.id)) {
                    return 1000;
                }
                if (cited.has(f.id)) {
                    return 500;
                }
                return 0;
            };
            return {
                f,
                score:
                    getEvidenceScore() +
                    (ranking.get(f.id) ?? 0) * 10 +
                    [...words(f.statement)].filter((term) => terms.has(term)).length,
            };
        })
        .sort((a, b) => b.score - a.score);
    return profile.experiences.flatMap((e) => {
        if (e.kind === "certification") {
            return [];
        }
        const statements = ranked.filter(({ f }) => f.experienceId === e.id).map(({ f }) => f.statement);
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
export type Materials = Application & { history: HistoryEntry[]; skills: string[]; coverLetter?: string | undefined };
