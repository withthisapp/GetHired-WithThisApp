/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Document
 */

import { z } from "zod";
import { confirmed } from "./evidence.ts";
import { contacts, hasHighlights, type CareerProfile, type Contact, type Details, type Experience } from "./model.ts";

export const resumeSections = ["work", "project", "education", "certification"] as const;
export const sectionNames = {
    work: "Experience",
    project: "Projects",
    education: "Education",
    skills: "Technical Skills",
    certification: "Certifications",
};
export const combinedHeading = "Technical Skills and Certifications";
export type Section = keyof typeof sectionNames;

// Keep the stored five-section order so switching back restores the original positions.
export function visibleSections(sections: Section[], compact = false) {
    return sections.filter((section) => !compact || section !== "certification");
}
export const sections = Object.keys(sectionNames) as Section[];
const order = sections;
export const headingSchema = z.partialRecord(z.enum(sections), z.string().trim().min(1).max(70));
export const templateSchema = z.enum(["Classic", "Modern", "Compact"]);
export const designSchema = z.strictObject({
    template: templateSchema,
    headings: headingSchema.optional(),
    paper: z.enum(["Letter", "A4"]),
    font: z.enum(["XCharter", "Heros", "Termes", "Pagella"]),
    size: z.number().min(9).max(13).multipleOf(0.5),
    margin: z.number().min(0.3).max(1),
    density: z.enum(["Roomy", "Standard", "Tight"]),
    dates: z.enum(["Short", "Numeric", "Long"]),
    order: z
        .array(z.enum(order))
        .length(order.length)
        .refine((a) => new Set(a).size === order.length),
    auto: z.boolean(),
});
export type Design = z.infer<typeof designSchema>;
export const classic: Design = {
    template: "Classic",
    paper: "Letter",
    font: "XCharter",
    size: 11,
    margin: 0.5,
    density: "Standard",
    dates: "Short",
    order,
    auto: true,
};

export function withTemplate(design: Design, template: Design["template"]): Design {
    const { font, size, density, margin } = classic;
    const next = { ...design, template, font, size, density, margin };
    if (template === "Modern") {
        return { ...next, font: "Heros", size: 10.5, margin: 0.6 };
    }
    if (template === "Compact") {
        return { ...next, font: "Termes", size: 10, density: "Tight", margin: 0.4 };
    }
    return next;
}

const lengthSchema = z.union([z.literal("auto"), z.literal(1), z.literal(2)]);
export const preferenceSchema = z.strictObject({
    pages: lengthSchema,
    template: designSchema.shape.template,
    paper: designSchema.shape.paper,
    sectionOrder: z.enum(["auto", "fixed"]).default("auto"),
    optimize: z.boolean(),
    prepare: z.boolean(),
    applyOnOpen: z.boolean(),
    autoStart: z.boolean().optional(),
    autoNext: z.boolean().optional(),
    upload: z.boolean().optional(),
    learn: z.boolean(),
    reuse: z.boolean(),
    answerContext: z.string().max(2000).optional(),
});
export type Preferences = z.infer<typeof preferenceSchema>;
export const defaults = preferenceSchema.parse({
    pages: "auto",
    template: "Classic",
    paper: "Letter",
    optimize: true,
    prepare: false,
    learn: true,
    reuse: true,
    applyOnOpen: true,
});

const ids = z
    .array(z.uuid())
    .max(500)
    .refine((a) => new Set(a).size === a.length);
export const versionSchema = z.strictObject({
    id: z.uuid(),
    version: z.int().nonnegative(),
    revision: z.int().nonnegative(),
    name: z.string().trim().min(1).max(120),
    pages: lengthSchema,
    design: designSchema.optional(),
    rewrites: z
        .array(
            z.strictObject({
                id: z.uuid(),
                confirmedAt: z.iso.datetime(),
                supporting: z.array(z.strictObject({ id: z.uuid(), confirmedAt: z.iso.datetime() })).optional(),
                text: z.string().trim().min(1).max(1500),
            }),
        )
        .max(500)
        .refine((a) => new Set(a.map((x) => x.id)).size === a.length)
        .optional(),
    compactSkills: z.boolean().optional(),
    showCourses: z.boolean().optional(),
    showSummaries: z.boolean().optional(),
    entries: ids,
    highlights: ids,
    skills: ids,
    header: z
        .array(z.enum(Object.keys(contacts) as Contact[]))
        .max(14)
        .refine((a) => new Set(a).size === a.length),
});
export type ResumeVersion = z.infer<typeof versionSchema>;
export function applyPreferences(v: ResumeVersion, preferences: Preferences): ResumeVersion {
    const { pages, template, paper, optimize } = preferences;
    return { ...v, pages, design: { ...withTemplate(classic, template), paper, auto: optimize } };
}

export function newVersion(profile: CareerProfile, preferences = defaults): ResumeVersion {
    // A bounded starting selection keeps the manual editor usable. Sol searches the full library.
    const compact = preferences.pages === 1;
    const limits = { work: 6, project: 3, education: 4, certification: compact ? 1 : 2 };
    const entries = profile.experiences.filter((e) => limits[e.kind]-- > 0);
    const highlights = entries.flatMap((e) =>
        profile.facts.filter((f) => confirmed(f) && f.experienceId === e.id).slice(0, 2),
    );
    return applyPreferences(
        {
            id: crypto.randomUUID(),
            version: 0,
            revision: profile.revision,
            name: "My resume",
            pages: 2,
            entries: entries.map((e) => e.id),
            highlights: highlights.map((f) => f.id),
            compactSkills: true,
            skills: profile.tags
                .filter((t) => t.category)
                .slice(0, { 1: 8, auto: 10, 2: 14 }[preferences.pages])
                .map((t) => t.id),
            header: [
                "fullName",
                "firstName",
                "lastName",
                "headline",
                "email",
                "phone",
                "city",
                "region",
                "website",
                "linkedIn",
                "github",
            ],
        },
        preferences,
    );
}

// Approved wording belongs to one confirmation of one highlight.
// Reopening an old selection must never revive a revoked claim.
export function refreshVersion(v: ResumeVersion, profile: CareerProfile): ResumeVersion {
    const entries = v.entries.filter((id) => profile.experiences.some((e) => e.id === id));
    const facts = new Set(
        profile.facts.filter((f) => confirmed(f) && entries.includes(f.experienceId)).map((f) => f.id),
    );
    const rewrites = v.rewrites?.filter(
        (edit) =>
            v.highlights.includes(edit.id) &&
            facts.has(edit.id) &&
            profile.facts.some(
                (f) =>
                    f.id === edit.id &&
                    f.confirmedAt === edit.confirmedAt &&
                    edit.supporting?.every((s) =>
                        profile.facts.some(
                            (other) =>
                                other.id === s.id &&
                                confirmed(other) &&
                                other.confirmedAt === s.confirmedAt &&
                                other.experienceId === f.experienceId,
                        ),
                    ) !== false,
            ),
    );
    return {
        ...v,
        ...(rewrites && { rewrites }),
        revision: profile.revision,
        entries,
        highlights: v.highlights.filter((id) => facts.has(id)),
        skills: v.skills.filter((id) => profile.tags.some((t) => t.id === id)),
    };
}

export function checkedVersion(input: unknown, profile: CareerProfile) {
    const version = versionSchema.parse(input);
    const current = refreshVersion(version, profile);
    if (
        version.rewrites?.length !== current.rewrites?.length ||
        version.revision !== current.revision ||
        version.entries.length !== current.entries.length ||
        version.highlights.length !== current.highlights.length ||
        version.skills.length !== current.skills.length
    ) {
        throw new Error("Profile changed. Reload your resume.");
    }
    return current;
}

// Only selected, public document fields cross the layout boundary.
export interface ResumeDocument {
    name: string;
    headline: string;
    contact: string[];
    entries: (Omit<Experience, "sourceId" | "workId"> & { bullets: string[]; bulletIds: string[] })[];
    skills: Map<string, string[]>;
    compactSkills?: boolean | undefined;
    pages: ResumeVersion["pages"];
    design: Design;
}

export function compose(version: ResumeVersion, profile: CareerProfile, details: Details): ResumeDocument {
    const v = checkedVersion(version, profile);
    const header = (key: Contact) => (v.header.includes(key) ? details[key]?.trim() : "");
    const name = header("fullName") || [header("firstName"), header("lastName")].filter(Boolean).join(" ");
    const contact = v.header
        .filter((k) => !["fullName", "firstName", "lastName", "headline"].includes(k))
        .map(header)
        .filter((s): s is string => !!s);
    const selected = v.entries.map((id) => profile.experiences.find((e) => e.id === id)!);
    const facts = v.highlights.map((id) => profile.facts.find((f) => f.id === id)!);
    const entries = selected.map(({ sourceId, workId, ...e }) => {
        const points = hasHighlights(e) ? facts.filter((f) => f.experienceId === e.id) : [];
        return {
            ...e,
            courses: v.showCourses ? e.courses : undefined,
            summary: v.showSummaries ? e.summary : undefined,
            bullets: points.map((f) => v.rewrites?.find((edit) => edit.id === f.id)?.text ?? f.statement),
            bulletIds: points.map((f) => f.id),
        };
    });
    const skills = new Map<string, string[]>();
    for (const id of v.skills) {
        const tag = profile.tags.find((t) => t.id === id)!;
        const category = v.compactSkills
            ? ""
            : tag.category ||
              {
                  technology: "Technologies",
                  skill: "Skills",
                  competency: "Competencies",
              }[tag.type];
        skills.set(category, [...(skills.get(category) ?? []), tag.name]);
    }
    return {
        name,
        headline: header("headline") || "",
        contact,
        entries,
        skills,
        compactSkills: v.compactSkills,
        pages: v.pages,
        design: v.design ?? classic,
    };
}
