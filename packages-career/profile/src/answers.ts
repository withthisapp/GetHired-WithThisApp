/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Answers
 */

import { z } from "zod";

// User-approved form answers are separate from generated drafts and resume evidence.
export const answerText = z.string().trim().min(1).max(5000);
export const lifetimes = ["30", "90", "365", "always"] as const;
export type Lifetime = (typeof lifetimes)[number];
export const answerChange = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("renew"),
        lifetime: z.enum(lifetimes),
        items: z
            .array(z.strictObject({ id: z.uuid(), updated: z.int() }))
            .min(1)
            .max(500),
    }),
    z.strictObject({
        action: z.literal("edit"),
        updated: z.int(),
        id: z.uuid(),
        answer: answerText,
        lifetime: z.enum(lifetimes).optional(),
    }),
    z.strictObject({ action: z.literal("resolve"), id: z.uuid(), updated: z.int(), accept: z.boolean() }),
    z.strictObject({ action: z.literal("remove"), id: z.uuid(), updated: z.int() }),
]);
export type AnswerChange = z.infer<typeof answerChange>;
// Meaning comes from public question text. Only a trusted applicant action
// can supply a value or establish provenance.
export const factMeaning = z.strictObject({
    context: z.enum(["general", "employer", "location", "posting", "dependent"]),
    expiresOnAnswerDate: z.boolean(),
    subject: z.string().trim().min(1).max(500),
    purpose: z.enum(["literal", "applicant", "fact", "experience", "narrative", "detail"]),
    queries: z.array(z.string().max(160)).max(3),
    qualifiers: z.array(z.strictObject({ name: z.string().max(80), value: z.string().max(240) })).max(12),
});
export const factSource = z.enum(["site", "panel", "review"]);
export type FactMeaning = z.infer<typeof factMeaning>;
export function literalMeaning(label: string): FactMeaning {
    return {
        purpose: "literal",
        context: "general",
        expiresOnAnswerDate: false,
        subject: label,
        queries: [],
        qualifiers: [],
    };
}

export interface ApplicationFact {
    meaning: FactMeaning;
    source: z.infer<typeof factSource>;
    id: string;
    question: string;
    answer: string;
    review: boolean;
    jobId?: string | undefined;
    job?: string | undefined;
    company?: string | undefined;
    condition?: string | undefined;
    updated: number;
    lifetime: Lifetime;
    proposed?: string | undefined;
}

export function memoryDeadline(updated: number, duration: Lifetime) {
    return duration !== "always" && updated ? updated + Number(duration) * 86400000 : Infinity;
}

export function expiration(item: ApplicationFact) {
    const age = memoryDeadline(item.updated, item.lifetime);
    const date =
        /^\d{4}-\d\d-\d\d$/.test(item.answer) && item.meaning.expiresOnAnswerDate
            ? new Date(item.answer + "T23:59:59.999").getTime()
            : Infinity;
    return Math.min(age, date);
}

export function memoryIssue(item: ApplicationFact, now = Date.now()) {
    if (item.proposed) {
        return "conflict";
    }
    if (!(expiration(item) > now)) {
        return "expired";
    }

    return undefined;
}

export function memoryVersion(item: Pick<ApplicationFact, "id" | "updated">) {
    return item.id + ":" + item.updated;
}

export function questionKey(label: string) {
    return label
        .normalize("NFKC")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/[\s*?？:：]+$/u, "")
        .trim();
}
