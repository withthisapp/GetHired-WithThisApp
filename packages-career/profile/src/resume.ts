/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Resume
 */

import { z } from "zod";
import type { CareerProfile } from "./model.ts";
import { classic, withTemplate, versionSchema, type ResumeVersion, type Section, type Design } from "./document.ts";
export * from "./document.ts";
export type Plan = ReturnType<typeof import("./layout.ts").paginate>;
export type ResumeFormat = "preview" | "pdf" | "docx" | "tex" | "zip";
export type ResumeOutput =
    | { bytes: Uint8Array; plan: Plan }
    | { saved: true }
    | { cancelled: true }
    | { error: string; plan?: Plan };
export const fitSchema = z.strictObject({
    version: versionSchema,
    job: z.string().trim().max(12000),
    usage: z.array(z.number().nonnegative()).min(1).max(300),
    points: z
        .array(z.strictObject({ id: z.uuid(), height: z.number().positive(), text: z.string().min(1).max(1500) }))
        .min(1)
        .max(300),
});
export type FitRequest = z.infer<typeof fitSchema>;
export type FitSuggestions = {
    edits: { id: string; text: string | null; reason: string }[];
    order: Section[];
    template: Design["template"];
};
export type DeleteResumeResult = "deleted" | "linked" | "stale";
export interface ResumeAPI {
    suggestFit(request: FitRequest): Promise<FitSuggestions | { error: string }>;
    cancelFit(): void;
    renderResume(version: ResumeVersion, format: ResumeFormat): Promise<ResumeOutput>;
    versions(): Promise<ResumeVersion[]>;
    saveVersion(version: ResumeVersion): Promise<ResumeVersion | null>;
    deleteResume(id: string, expectedVersion: number): Promise<DeleteResumeResult>;
}

export function applyChoices(v: ResumeVersion, profile: CareerProfile, result: FitSuggestions, choices: string[]) {
    const highlights = [...v.highlights];
    const rewrites = new Map(v.rewrites?.map((edit) => [edit.id, edit]));
    for (const { id, text } of result.edits) {
        const index = highlights.indexOf(id);
        if (index < 0 || !choices.includes(id)) {
            continue;
        }
        if (text === null) {
            highlights.splice(index, 1);
            rewrites.delete(id);
        } else {
            const confirmedAt = profile.facts.find((f) => f.id === id)?.confirmedAt;
            if (confirmedAt) {
                rewrites.set(id, { ...rewrites.get(id), id, text, confirmedAt });
            }
        }
    }
    const current = v.design ?? classic;
    const design = choices.includes("template") ? withTemplate(current, result.template) : { ...current };
    if (choices.includes("order")) {
        design.order = result.order;
    }
    return { ...v, highlights, rewrites: [...rewrites.values()], design };
}
