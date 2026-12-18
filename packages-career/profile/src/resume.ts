/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Resume
 */

import { z } from "zod";
import { versionSchema, type ResumeVersion, type Section, type Design, type Preferences } from "./document.ts";
export * from "./document.ts";
export type Plan = ReturnType<typeof import("./layout.ts").paginate>;
export type ResumeFormat = "preview" | "pdf" | "docx" | "tex" | "zip";
export type ResumeOutput =
    { bytes: Uint8Array; plan: Plan } | { saved: true } | { cancelled: true } | { error: string; plan?: Plan };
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
export interface ResumeAPI {
    preferences(): Promise<Preferences>;
    savePreferences(input: Preferences): Promise<boolean>;
    suggestFit(request: FitRequest): Promise<FitSuggestions | { error: string }>;
    cancelFit(): void;
    renderResume(version: ResumeVersion, format: ResumeFormat): Promise<ResumeOutput>;
    versions(): Promise<ResumeVersion[]>;
    saveVersion(version: ResumeVersion): Promise<ResumeVersion | null>;
    removeVersion(id: string, version: number): Promise<boolean>;
}
