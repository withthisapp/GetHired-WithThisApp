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
        id: z.uuid(),
        answer: answerText,
        lifetime: z.enum(lifetimes).optional(),
    }),
    z.strictObject({ action: z.literal("resolve"), id: z.uuid(), updated: z.int(), accept: z.boolean() }),
    z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
]);
export type AnswerChange = z.infer<typeof answerChange>;
export interface SavedAnswer {
    id: string;
    question: string;
    answer: string;
    review: boolean;
    jobId?: string | undefined;
    job?: string | undefined;
    company?: string | undefined;
    condition?: string | undefined;
    updated?: number;
    lifetime?: Lifetime;
    proposed?: string | undefined;
}

export function defaultLifetime(question: string): Lifetime {
    return /availability|available|\bnotice\b|(?:start|join|begin)(?:ing)? (?:date|work)|when can you|search status|relocat|commut|薪资|入职|到岗|salary|compensation/i.test(
        question,
    )
        ? "90"
        : "always";
}

export function expiration(item: SavedAnswer) {
    const duration = item.lifetime ?? defaultLifetime(item.question);
    const age = duration !== "always" && item.updated ? item.updated + Number(duration) * 86400000 : Infinity;
    const date =
        /^\d{4}-\d\d-\d\d$/.test(item.answer) &&
        /start|join|availability|available|begin|入职|到岗/i.test(item.question)
            ? new Date(item.answer + "T23:59:59.999").getTime()
            : Infinity;
    return Math.min(age, date);
}

export function memoryIssue(item: SavedAnswer, now = Date.now()) {
    if (item.proposed) {
        return "conflict";
    }
    if (!(expiration(item) > now)) {
        return "expired";
    }

    return undefined;
}

export function memoryVersion(item: Pick<SavedAnswer, "id" | "updated">) {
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
