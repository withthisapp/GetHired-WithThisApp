/**
 * @author GetHired Contributers
 * @package Career Profile
 * @namespace Root
 * @description Local
 */

import { contacts, type Contact } from "./index.ts";
import { documentSchema, draftSchema, type ResumeDraft } from "./import.ts";

// Local import favors explicit labels and conventional resume headings over inferred facts.
export function localDraft(input: unknown, folder = false): ResumeDraft {
    const doc = documentSchema.parse(input);
    const draft: ResumeDraft = { id: crypto.randomUUID(), file: doc.file, skipped: 0, contacts: [], experiences: [], skills: [] };
    const schema = draftSchema.shape;
    function contact(field: Contact, value: string | undefined, page: number) {
        if (!value || draft.contacts.some(c => c.field === field)) return;
        const parsed = schema.contacts.element.safeParse({ field, value, page });
        if (parsed.success) draft.contacts.push(parsed.data);
        else draft.skipped++;
    }

    let role: ResumeDraft["experiences"][number] | undefined;
    let skills = false;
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
            if (/^(?:work experience|employment|experience|education|projects?|工作经历|教育经历|项目经历)[:：]?$/i.test(line)) {
                skills = false;
                role = undefined;
                continue;
            }
            if (folder && label && /^(role|title|project|degree|职位|项目|学位)$/i.test(label[1])) {
                const next = lines[index + 1]?.trim();
                const company = next?.match(/^(?:company|organization|school|employer|公司|学校|组织)[:：]\s*(.+)$/i);
                if (company) {
                    const fields = { title: label[2], organization: company[1], start: "", end: "" };
                    const parsed = schema.experiences.element.safeParse({ fields, page, quote: line + " " + next, bullets: [] });
                    if (parsed.success && draft.experiences.length < 40) {
                        role = parsed.data;
                        draft.experiences.push(role);
                        skills = false;
                        index++;
                        continue;
                    }
                }
            }
            const section = line.match(/^(skills?|technologies|技能|技术栈)(?:[:：]\s*|$)(.*)$/i);
            if (section) { skills = true; role = undefined; }
            const bullet = line.match(/^[-*•▪–]\s*(.+)/);
            if (role && bullet) {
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
                const fields = { title: parts[0], organization: parts[1], start: dates[0] ?? "", end: dates[1]?.toLowerCase() ?? "" };
                const parsed = schema.experiences.element.safeParse({ fields, quote: line, page, bullets: [] });
                role = parsed.data;
                if (role && draft.experiences.length < 40) draft.experiences.push(role);
                else draft.skipped++;
                skills = false;
                continue;
            }
            if (skills) {
                const type = section?.[1].toLowerCase() === "technologies" ? "technology" : "skill";
                for (const name of (section?.[2] ?? bullet?.[1] ?? line).split(/[,;，；、]/).filter(Boolean)) {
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
