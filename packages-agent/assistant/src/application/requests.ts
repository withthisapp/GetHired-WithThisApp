/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Requests
 */

import { z } from "zod";
import { applicationFields, contactLimit } from "@get-hired/career-profile";
import { lifetimes } from "@get-hired/career-profile/answers";
import { documentBudget, categories, type Remember } from "@get-hired/career-application";

const applicationTools = ["questions", "history", "resume", "letter"] as const;
const id = z.uuid();
const jobId = z.string().regex(/^[a-f0-9]{64}$/);
export const applicationRequest = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("solve"),
        token: id,
        ids: z
            .array(id)
            .min(1)
            .max(20)
            .refine((ids) => new Set(ids).size === ids.length),
        jobId: jobId.optional(),
    }),
    z.strictObject({
        action: z.literal("plan"),
        tools: z
            .array(z.enum(applicationTools))
            .min(1)
            .max(applicationTools.length)
            .refine((items) => new Set(items).size === items.length),
        documents: z.boolean().optional(),
        token: id,
        job: z.boolean(),
    }),
    z.strictObject({ action: z.literal("open"), jobId }),
    z.strictObject({ action: z.literal("forgetStyle"), jobId, version: z.string().min(1).max(80) }),
    z.strictObject({ action: z.literal("exportLetter"), jobId, expected: id }),
    z.strictObject({ action: z.literal("composeLetter"), jobId, regenerate: z.boolean().optional() }),
    z.strictObject({
        action: z.literal("editLetter"),
        jobId,
        expected: id,
        text: z.string().trim().min(1).max(documentBudget),
    }),
    z.strictObject({
        action: z.literal("letter"),
        preview: z.literal(true).optional(),
        documents: z.boolean(),
        jobId,
        id,
        reviewed: id.optional(),
    }),
    z.strictObject({
        action: z.literal("upload"),
        version: z.string().max(64),
        documents: z.boolean(),
        id,
        jobId,
        profile: z.literal(true).optional(),
    }),
    z.strictObject({ action: z.literal("reveal"), id }),
    z.strictObject({ action: z.literal("choices"), ids: z.array(id).min(1).max(6) }),
    z.strictObject({ action: z.literal("next"), id }),
    z.strictObject({
        action: z.literal("add"),
        jobId: jobId.optional(),
        id,
        section: z.enum(["work", "project", "education"]),
        count: z.int().min(1).max(20),
    }),
    z.strictObject({
        action: z.literal("batch"),
        adaptive: z.literal(true).optional(),
        jobId: jobId.optional(),
        values: z
            .array(
                z.strictObject({
                    id,
                    profile: z.literal(true).optional(),
                    resolveOption: z.literal(true).optional(),
                    memory: z.string().max(80).optional(),
                    value: z.string().min(1).max(5000),
                }),
            )
            .min(1)
            .max(100),
    }),
    z.strictObject({ action: z.literal("detect"), version: z.int().positive().optional() }),
    z.strictObject({ action: z.literal("refresh"), jobId }),
    z.strictObject({ action: z.literal("load"), jobId }),
    z.strictObject({ action: z.literal("forget"), jobId }),
]);
export const requestSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("scan") }),
    z.strictObject({ action: z.literal("job") }),
    z.strictObject({ action: z.literal("match"), jobId: jobId.optional(), ids: z.array(id).min(1).max(100) }),
    z.strictObject({
        action: z.literal("analyze"),
        text: z.string().trim().min(1).max(16000),
        source: z
            .strictObject({
                host: z.string().min(1).max(253),
                title: z.string().max(180),
                employer: z.string().max(300),
                url: z.string().max(4096).optional(),
                location: z.string().max(240).optional(),
            })
            .optional(),
    }),
    z.strictObject({ action: z.literal("draft"), id, jobId: jobId.optional() }),
    z.strictObject({
        action: z.literal("option"),
        id,
        preferred: z.enum([...categories.source, ...categories.workMode]).optional(),
    }),
    z.strictObject({
        action: z.literal("fill"),
        id,
        value: z.string().min(1).max(5000),
        confirmed: z.literal(true).optional(),
        jobId: jobId.optional(),
        rule: z
            .strictObject({
                scope: z.string().min(1).max(700),
                until: z.iso.date().optional(),
                limit: z.int().min(0).max(100).optional(),
            })
            .optional(),
        lifetime: z.enum(lifetimes).optional(),
        replace: z.string().max(contactLimit).optional(),
        remember: z.enum(["shared", "company", "job", ...Object.keys(applicationFields)] as Remember[]).optional(),
    }),
]);

export type AssistantRequest = z.infer<typeof applicationRequest> | z.infer<typeof requestSchema>;
