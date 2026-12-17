/**
 * @author GetHired Contributers
 * @package Career Profile
 * @namespace Root
 * @description Answers
 */

import { z } from "zod";

// User-approved form answers are separate from generated drafts and resume evidence.
export const answerText = z.string().trim().min(1).max(5000);
export const answerChange = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("edit"), id: z.uuid(), answer: answerText }),
    z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
]);
export type AnswerChange = z.infer<typeof answerChange>;
export interface SavedAnswer {
    id: string;
    question: string;
    answer: string;
    review: boolean;
    jobId?: string;
    job?: string;
}

export function questionKey(label: string) {
    return label.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/[\s*?？:：]+$/u, "").trim();
}
