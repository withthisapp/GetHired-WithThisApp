/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Sol
 */

import { z } from "zod";

export const templateSchema = z.enum(["Classic", "Modern", "Compact"]);
export const paperSchema = z.enum(["Letter", "A4"]);
export const lengthSchema = z.union([z.literal("auto"), z.literal(1), z.literal(2)]);
export const preferenceSchema = z
    .strictObject({
        autonomy: z.enum(["manual", "prepare", "apply"]),
        background: z.boolean(),
        documents: z.strictObject({
            pages: lengthSchema,
            sectionOrder: z.enum(["auto", "fixed"]),
            letter: z.enum(["skip", "preview", "attach"]),
            additional: z.boolean(),
        }),
        memory: z.enum(["off", "learn", "reuse", "both"]),
        writing: z.string().trim().max(2000),
        design: z.strictObject({ template: templateSchema, paper: paperSchema }),
    })
    .refine((p) => p.autonomy !== "manual" || !p.background);

export type Preferences = z.infer<typeof preferenceSchema>;
export const defaults = preferenceSchema.parse({
    autonomy: "apply",
    background: false,
    memory: "both",
    documents: { pages: "auto", sectionOrder: "auto", letter: "attach", additional: false },
    writing: "",
    design: { template: "Classic", paper: "Letter" },
});

// Send capabilities to the form, never the applicant's writing instructions.
export function solPermissions({ autonomy, background, memory, documents }: Preferences) {
    return {
        apply: autonomy === "apply",
        prepare: autonomy === "prepare",
        background: autonomy !== "manual" && background,
        learn: memory === "both" || memory === "learn",
        reuse: memory === "both" || memory === "reuse",
        letter: documents.letter,
        additional: documents.additional,
    };
}
export type SolPermissions = ReturnType<typeof solPermissions>;

// Apply prepares requested documents on demand. Scanning other loaded jobs is a separate grant.
export function mayPrepare(access: SolPermissions, active: boolean) {
    return access.background || (active && access.prepare);
}

export function mayApply(access: SolPermissions | undefined, recognized: boolean, frame?: string) {
    return !!access?.apply && recognized && !frame;
}

// A user can grant document access for one job without enabling unattended applications.
export function documentAccess(access: SolPermissions | undefined, documents: boolean) {
    return {
        resume: documents && !!access,
        letter: documents && access ? access.letter : ("skip" as const),
    };
}

// Review authorizes the displayed revision only. A new draft needs a new decision.
export function letterDelivery(
    mode: SolPermissions["letter"],
    draft: string,
    { reviewed, preview }: { reviewed?: string | undefined; preview?: boolean | undefined },
) {
    if (mode === "skip" || (reviewed !== undefined && reviewed !== draft)) {
        return "deny";
    }
    return preview || (mode === "preview" && !reviewed) ? "draft" : "deliver";
}
