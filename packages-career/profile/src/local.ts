/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Local
 */

import { names } from "@get-hired/career-tags";
import { parseDocument } from "yaml";
import { z } from "zod";
import { contacts, hasHighlights, type Contact, type EntryKind } from "./index.ts";
import { documentSchema, extractedDocumentSchema, draftSchema, structuredFile, type ResumeDraft } from "./import.ts";

// Read only explicit JSON Resume fields from the edited preview. Never follow
// schema URLs, expand aliases, or treat unrelated config keys as career facts.
const text = z.string().trim().catch("");
const strings = z.array(text).catch([]);
const dates = { startDate: text, endDate: text };
const evidence = {
    id: text, highlights: strings, highlightIds: strings,
    optionalHighlights: z.array(z.object({ id: text, text, tags: strings })).optional(),
};
const resume = z.object({
    basics: z.object({
        name: text, email: text, phone: text, url: text, label: text,
        profiles: z.array(z.object({ network: text, url: text })).optional(),
        location: z.object({ city: text, region: text, postalCode: text, countryCode: text }).nullish(),
    }).nullish(),
    work: z.array(z.object({ position: text, name: text, summary: text, location: text, ...evidence, ...dates })).optional(),
    education: z.array(z.object({ institution: text, studyType: text, area: text, location: text, score: text, courses: strings, ...dates })).optional(),
    projects: z.array(z.object({
        name: text, entity: z.string().trim().nullish(), description: text,
        url: text, keywords: strings, roles: strings, ...evidence, ...dates
    })).optional(),
    skills: z.array(z.object({ name: text, keywords: strings })).optional(),
    certificates: z.array(z.object({ name: text, issuer: text, date: text, url: text })).optional(),
});

function structuredResume(file: string, preview: string) {
    if (/\.json$/i.test(file)) return resume.parse(JSON.parse(preview));
    const doc = parseDocument(preview, {
        schema: "failsafe", resolveKnownTags: false, stringKeys: true, logLevel: "silent",
    });
    if (doc.errors.length || doc.warnings.length) throw new Error("Invalid or unsupported YAML");
    return resume.parse(doc.toJS({ maxAliasCount: 0 }));
}

function month(value: string) {
    return value.match(/^\d{4}-(?:0[1-9]|1[0-2])(?=$|-\d{2}$)/)?.[0] ?? "";
}

// Local import favors explicit labels and conventional resume headings over inferred facts.
export function localDraft(input: unknown, folder = false): ResumeDraft {
    const doc = (folder ? extractedDocumentSchema : documentSchema).parse(input);
    const draft: ResumeDraft = { id: crypto.randomUUID(), file: doc.file, skipped: 0, contacts: [], experiences: [], skills: [] };
    const schema = draftSchema.shape;
    function contact(field: Contact, value: string | undefined, page: number) {
        if (!value || draft.contacts.some(c => c.field === field)) return;
        const parsed = schema.contacts.element.safeParse({ field, value, page });
        if (parsed.success) draft.contacts.push(parsed.data);
        else draft.skipped++;
    }

    if (structuredFile.test(doc.file)) {
        const data = structuredResume(doc.file, doc.pages.join("\n"));
        const basics = data.basics;
        contact("fullName", basics?.name, 1);
        contact("email", basics?.email, 1);
        contact("phone", basics?.phone, 1);
        contact("website", basics?.url, 1);
        contact("headline", basics?.label, 1);
        for (const p of basics?.profiles ?? []) {
            if (/^linkedin$/i.test(p.network)) contact("linkedIn", p.url, 1);
            if (/^github$/i.test(p.network)) contact("github", p.url, 1);
        }
        contact("city", basics?.location?.city, 1);
        contact("region", basics?.location?.region, 1);
        contact("postalCode", basics?.location?.postalCode, 1);
        contact("country", basics?.location?.countryCode, 1);

        const add = (fields: Record<string, unknown>, dates: { startDate: string; endDate: string },
            source?: Pick<NonNullable<typeof data.work>[number], keyof typeof evidence>) => {
            const start = month(dates.startDate);
            const end = /^present$/i.test(dates.endDate) ? "present" : month(dates.endDate);
            const values = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== "" && (!Array.isArray(v) || v.length)));
            const parsed = schema.experiences.element.safeParse({
                fields: {
                    ...values, title: fields.title, organization: fields.organization, start, end,
                    ...(source?.id && { sourceId: source.id })
                }, page: 1, quote: fields.title, bullets: [],
            });
            if (!parsed.success || draft.experiences.length >= 40) { draft.skipped++; return; }
            const role = parsed.data;
            draft.experiences.push(role);
            if (!source) return;
            const bullets = [
                ...source.highlights.map((statement, i) => ({ statement, sourceId: source.highlightIds[i] })),
                ...(source.optionalHighlights ?? []).map(h => ({ statement: h.text, sourceId: h.id, keywords: h.tags })),
            ];
            for (const b of bullets) {
                const result = schema.experiences.element.shape.bullets.element.safeParse({
                    ...b, sourceId: b.sourceId || undefined, page: 1, tags: [],
                });
                if (result.success && role.bullets.length < 200) role.bullets.push(result.data);
                else draft.skipped++;
            }
        };
        for (const w of data.work ?? []) add({
            kind: "work", title: w.position, organization: w.name,
            summary: w.summary, location: w.location
        }, w, w);
        for (const s of data.education ?? []) add({
            kind: "education", title: s.studyType || s.area, organization: s.institution,
            area: s.studyType ? s.area : "", score: s.score, courses: s.courses, location: s.location
        }, s);
        for (const p of data.projects ?? []) add({
            kind: "project", title: p.name, organization: p.entity || null,
            url: p.url, summary: p.description, role: p.roles.join(", "), keywords: p.keywords
        }, p, p);
        for (const c of data.certificates ?? []) add({ kind: "certification", title: c.name, organization: c.issuer, url: c.url },
            { startDate: c.date, endDate: "" });
        for (const skill of data.skills ?? []) {
            for (const name of skill.keywords) {
                const item = schema.skills.element.safeParse({ tag: { name, type: "skill" }, page: 1, ...(skill.name && { category: skill.name }) });
                if (item.success && draft.skills.length < 80) draft.skills.push(item.data);
                else draft.skipped++;
            }
        }
        if (!draft.contacts.length && !draft.experiences.length && !draft.skills.length) throw new Error("No JSON Resume fields");
        return draftSchema.parse(draft);
    }

    let role: ResumeDraft["experiences"][number] | undefined;
    let skills = false;
    let sectionKind: EntryKind = "work";
    for (const [i, text] of doc.pages.entries()) {
        const page = i + 1;
        const lines = text.split(/\r?\n/);
        for (let index = 0; index < lines.length; index++) {
            const raw = lines[index];
            const line = raw.trim().replace(/^#+\s*/, "").replaceAll("**", "").trim();
            if (!line) continue;
            const label = line.match(/^([^:：]{1,24})[:：]\s*(.+)$/);
            const field = label && (Object.keys(contacts) as Contact[]).find(k => contacts[k].toLowerCase() === label[1].toLowerCase());
            if (field && label) { contact(field, label[2], page); continue; }
            if (/^(?:work experience|employment|experience|education|projects?|certific(?:ations?|ates?)|工作经历|教育经历|项目经历|证书)[:：]?$/i.test(line)) {
                sectionKind = /education|教育/i.test(line) ? "education" : /project|项目/i.test(line) ? "project" :
                    /certific|证书/i.test(line) ? "certification" : "work";
                skills = false;
                role = undefined;
                continue;
            }
            if (label && (/^(project|personal project|independent project|项目|个人项目)$/i.test(label[1]) ||
                (folder && /^(role|title|degree|职位|学位)$/i.test(label[1])))) {
                const next = lines[index + 1]?.trim();
                const company = next?.match(/^(?:company|organization|school|employer|公司|学校|组织)[:：]\s*(.+)$/i);
                if (company || /project|项目/i.test(label[1])) {
                    const kind = /project|项目/i.test(label[1]) ? "project" : /degree|学位/i.test(label[1]) ? "education" : "work";
                    const fields = { kind, title: label[2], organization: company?.[1] ?? null, start: "", end: "" };
                    const parsed = schema.experiences.element.safeParse({ fields, page, quote: company ? line + " " + next : line, bullets: [] });
                    if (parsed.success && draft.experiences.length < 40) {
                        role = parsed.data;
                        draft.experiences.push(role);
                        skills = false;
                        if (company) index++;
                        continue;
                    }
                }
            }
            const section = line.match(/^(skills?|technologies|技能|技术栈)(?:[:：]\s*|$)(.*)$/i);
            if (section) { skills = true; role = undefined; }
            const bullet = line.match(/^[-*•▪–]\s*(.+)/);
            if (role && hasHighlights(role.fields) && bullet) {
                const statement = bullet[1].trim();
                if (statement.length <= 1500 && role.bullets.length < 40) role.bullets.push({ statement, page, tags: [] });
                else draft.skipped++;
                continue;
            }
            const email = line.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0];
            const linkedIn = line.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[^\s|]+/i)?.[0];
            if (email || linkedIn) {
                contact("email", email, page);
                contact("linkedIn", linkedIn, page);
                continue;
            }
            if (/^\+?[\d (][\d ()-]{6,}\d$/.test(line) && !/^\d{4}\s*-\s*\d{4}$/.test(line)) {
                contact("phone", line, page);
                continue;
            }
            const parts = line.split(/\s+(?:at|@|[-–—|·])\s+|\s*\|\s*/i);
            if (!section && parts.length >= 2 && !/^\d{4}/.test(parts[0])) {
                const dates = parts.slice(2).join(" ").match(/\d{4}-\d{2}|present/gi) ?? [];
                const fields = { kind: sectionKind, title: parts[0], organization: parts[1], start: dates[0] ?? "", end: dates[1]?.toLowerCase() ?? "" };
                const parsed = schema.experiences.element.safeParse({ fields, quote: line, page, bullets: [] });
                role = parsed.data;
                if (role && draft.experiences.length < 40) draft.experiences.push(role);
                else draft.skipped++;
                skills = false;
                continue;
            }
            if (skills) {
                const type = section?.[1].toLowerCase() === "technologies" ? "technology" : "skill";
                for (const name of names(section?.[2] ?? bullet?.[1] ?? line)) {
                    const item = schema.skills.element.safeParse({ tag: { name, type }, page });
                    if (item.success && draft.skills.length < 80) draft.skills.push(item.data);
                    else draft.skipped++;
                }
            } else if ((!folder || /r[ée]sum[ée]|\bcv\b|简历/i.test(doc.file)) && !draft.contacts.length && !role && /^[\p{L}.'-]+(?: [\p{L}.'-]+){1,3}$/u.test(line)) {
                contact("fullName", line, page);
            } else draft.skipped++;
        }
    }
    if (!draft.contacts.length && !draft.experiences.length && !draft.skills.length) throw new Error("No matching fields");
    return draftSchema.parse(draft);
}
