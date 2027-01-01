/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Tracker
 */

import { z } from "zod";
import type { Report } from "./materials.ts";

export const stages = ["Saved", "Applying", "Applied", "Interview", "Offer", "Rejected", "Withdrawn"] as const;
export type Stage = (typeof stages)[number];
const source = z.strictObject({
    title: z.string().trim().min(1).max(300),
    employer: z.string().max(300),
    location: z.string().max(240),
    url: z.string().max(4096),
    description: z.string().max(16000),
    jobId: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
});
export type TrackSource = z.infer<typeof source>;
const id = z.uuid();
export const trackerCommand = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("list") }),
    z.strictObject({ action: z.literal("due"), day: z.iso.date() }),
    z.strictObject({ action: z.literal("check"), source }),
    z.strictObject({ action: z.literal("save"), source }),
    z.strictObject({
        action: z.literal("begin"),
        source,
        pageId: z.int(),
        again: z.boolean(),
        continuing: id.optional(),
        step: z.string().max(180),
        frame: z.string().optional(),
    }),
    z.strictObject({ action: z.literal("confirm"), id, pageId: z.int() }),
    z.strictObject({ action: z.literal("detail"), id }),
    z.strictObject({ action: z.literal("pdf"), id }),
    z.strictObject({
        action: z.literal("attach"),
        id,
        name: z
            .string()
            .min(1)
            .max(255)
            .regex(/^[^/\\]+$/),
        bytes: z
            .instanceof(Uint8Array)
            .refine((data) => data.length <= 10_000_000 && new TextDecoder().decode(data.subarray(0, 5)) === "%PDF-"),
    }),
    z.strictObject({ action: z.literal("remove"), id }),
    z.strictObject({
        action: z.literal("edit"),
        id,
        status: z.enum(stages).optional(),
        notes: z.string().max(10000).optional(),
        followUp: z.union([z.iso.date(), z.literal("")]).optional(),
        resume: z.string().max(150).optional(),
    }),
]);
export type TrackerCommand = z.infer<typeof trackerCommand>;
export interface Tracked {
    id: string;
    title: string;
    employer: string;
    location: string;
    url: string;
    status: Stage;
    created: number;
    updated: number;
    applied: number | null;
    interviewed: number | null;
    offered: number | null;
    followUp: string;
    notes: string;
    resume: string;
    step: string;
}
const recordedAnswer = z.strictObject({
    question: z.string().min(1).max(500),
    draft: z.string().optional(),
    answer: z.string().optional(),
});
export type RecordedAnswer = z.infer<typeof recordedAnswer>;
export const recordedAnswers = z.array(recordedAnswer).max(100);
export interface RecordDetail extends Tracked {
    description: string;
    report?: Report;
    answers: RecordedAnswer[] | null;
    hasPDF: boolean;
    events: { time: number; message: string }[];
}
type Updated = { item: RecordDetail; match: Tracked };
export interface TrackerReplies {
    list: { records: Tracked[] };
    due: { due: number };
    detail: { item: RecordDetail };
    check: { match: Tracked | undefined; similar: boolean | undefined };
    save: { match: Tracked };
    begin: { match: Tracked; error?: string };
    confirm: Updated;
    edit: Updated;
    pdf: { bytes: Uint8Array | undefined };
    attach: { item: RecordDetail };
    remove: { removed: boolean };
}
export type TrackerResult<Action extends TrackerCommand["action"]> =
    | TrackerReplies[Action]
    | { error: string; match?: Tracked };

export function rates(rows: Tracked[]) {
    const sent = rows.filter((r) => r.applied !== null);
    const interviewed = sent.filter((r) => r.interviewed !== null).length;
    const offered = sent.filter((r) => r.offered !== null).length;
    const percent = (n: number) => (sent.length ? Math.round((1000 * n) / sent.length) / 10 + "%" : "—");
    return {
        sent: sent.length,
        interviewed,
        offered,
        interviewRate: percent(interviewed),
        offerRate: percent(offered),
    };
}
