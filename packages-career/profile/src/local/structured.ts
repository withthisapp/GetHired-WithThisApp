/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Local
 * @description Structured
 */

import { parseDocument } from "yaml";
import { z } from "zod";
import { draftSchema } from "../import.ts";
import type { DraftTarget } from "./draft.ts";

// Read only explicit JSON Resume fields from the edited preview. Never follow
// schema URLs, expand aliases, or treat unrelated config keys as career facts.
const text = z.string().trim().catch("");
const strings = z.array(text).catch([]);
const dates = { startDate: text, endDate: text };
const evidence = {
    id: text,
    highlights: strings,
    highlightIds: strings,
    optionalHighlights: z.array(z.object({ id: text, text, tags: strings })).optional(),
};
const resume = z.object({
    basics: z
        .object({
            name: text,
            email: text,
            phone: text,
            url: text,
            label: text,
            profiles: z.array(z.object({ network: text, url: text })).optional(),
            location: z.object({ city: text, region: text, postalCode: text, countryCode: text }).nullish(),
        })
        .nullish(),
    work: z
        .array(z.object({ position: text, name: text, summary: text, location: text, ...evidence, ...dates }))
        .optional(),
    education: z
        .array(
            z.object({
                institution: text,
                studyType: text,
                area: text,
                location: text,
                score: text,
                courses: strings,
                ...dates,
            }),
        )
        .optional(),
    projects: z
        .array(
            z.object({
                name: text,
                entity: z.string().trim().nullish(),
                description: text,
                url: text,
                keywords: strings,
                roles: strings,
                ...evidence,
                ...dates,
            }),
        )
        .optional(),
    skills: z.array(z.object({ name: text, keywords: strings })).optional(),
    certificates: z.array(z.object({ name: text, issuer: text, date: text, url: text })).optional(),
});

function structuredResume(file: string, preview: string) {
    if (/\.json$/i.test(file)) {
        return resume.parse(JSON.parse(preview));
    }
    const doc = parseDocument(preview, {
        schema: "failsafe",
        resolveKnownTags: false,
        stringKeys: true,
        logLevel: "silent",
    });
    if (doc.errors.length || doc.warnings.length) {
        throw new Error("Invalid or unsupported YAML");
    }
    return resume.parse(doc.toJS({ maxAliasCount: 0 }));
}

function month(value: string) {
    return value.match(/^\d{4}-(?:0[1-9]|1[0-2])(?=$|-\d{2}$)/)?.[0] ?? "";
}

type StructuredResume = z.infer<typeof resume>;

function readContacts(basics: StructuredResume["basics"], contact: DraftTarget["contact"]) {
    contact("fullName", basics?.name, 1);
    contact("email", basics?.email, 1);
    contact("phone", basics?.phone, 1);
    contact("website", basics?.url, 1);
    contact("headline", basics?.label, 1);
    for (const p of basics?.profiles ?? []) {
        if (/^linkedin$/i.test(p.network)) {
            contact("linkedIn", p.url, 1);
        }
        if (/^github$/i.test(p.network)) {
            contact("github", p.url, 1);
        }
    }
    contact("city", basics?.location?.city, 1);
    contact("region", basics?.location?.region, 1);
    contact("postalCode", basics?.location?.postalCode, 1);
    contact("country", basics?.location?.countryCode, 1);
}

function readExperiences(data: StructuredResume, draft: DraftTarget["draft"]) {
    const schema = draftSchema.shape;
    const add = (
        fields: Record<string, unknown>,
        duration: { startDate: string; endDate: string },
        source?: Pick<NonNullable<typeof data.work>[number], keyof typeof evidence>,
    ) => {
        const start = month(duration.startDate);
        const end = /^present$/i.test(duration.endDate) ? "present" : month(duration.endDate);
        const values = Object.fromEntries(
            Object.entries(fields).filter(([, v]) => v !== "" && (!Array.isArray(v) || v.length)),
        );
        const parsed = schema.experiences.element.safeParse({
            fields: {
                ...values,
                title: fields.title,
                organization: fields.organization,
                start,
                end,
                ...(source?.id && { sourceId: source.id }),
            },
            page: 1,
            quote: fields.title,
            bullets: [],
        });
        if (!parsed.success || draft.experiences.length >= 40) {
            draft.skipped++;
            return;
        }
        const role = parsed.data;
        draft.experiences.push(role);
        if (!source) {
            return;
        }
        const bullets = [
            ...source.highlights.map((statement, i) => ({ statement, sourceId: source.highlightIds[i] })),
            ...(source.optionalHighlights ?? []).map((h) => ({
                statement: h.text,
                sourceId: h.id,
                keywords: h.tags,
            })),
        ];
        for (const b of bullets) {
            const result = schema.experiences.element.shape.bullets.element.safeParse({
                ...b,
                sourceId: b.sourceId || undefined,
                page: 1,
                tags: [],
            });
            if (result.success && role.bullets.length < 200) {
                role.bullets.push(result.data);
            } else {
                draft.skipped++;
            }
        }
    };
    for (const w of data.work ?? []) {
        add(
            {
                kind: "work",
                title: w.position,
                organization: w.name,
                summary: w.summary,
                location: w.location,
            },
            w,
            w,
        );
    }
    for (const s of data.education ?? []) {
        add(
            {
                kind: "education",
                title: s.studyType || s.area,
                organization: s.institution,
                area: s.studyType ? s.area : "",
                score: s.score,
                courses: s.courses,
                location: s.location,
            },
            s,
        );
    }
    for (const p of data.projects ?? []) {
        add(
            {
                kind: "project",
                title: p.name,
                organization: p.entity || null,
                url: p.url,
                summary: p.description,
                role: p.roles.join(", "),
                keywords: p.keywords,
            },
            p,
            p,
        );
    }
    for (const c of data.certificates ?? []) {
        add(
            { kind: "certification", title: c.name, organization: c.issuer, url: c.url },
            { startDate: c.date, endDate: "" },
        );
    }
}

export function readStructured(pages: string[], { draft, contact, skill }: DraftTarget) {
    const data = structuredResume(draft.file, pages.join("\n"));

    readContacts(data.basics, contact);
    readExperiences(data, draft);
    for (const group of data.skills ?? []) {
        for (const name of group.keywords) {
            skill(name, "skill", 1, group.name);
        }
    }
}
