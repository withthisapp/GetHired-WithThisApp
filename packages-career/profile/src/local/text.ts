/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Local
 * @description Text
 */

import { names } from "@get-hired/career-tags";
import { contacts, hasHighlights, type Contact, type EntryKind } from "../model.ts";
import { draftSchema } from "../import.ts";
import type { DraftTarget } from "./draft.ts";

const schema = draftSchema.shape;

function heading(line: string): EntryKind | undefined {
    if (
        /^(?:work experience|employment|experience|education|projects?|certific(?:ations?|ates?)|工作经历|教育经历|项目经历|证书)[:：]?$/i.test(
            line,
        )
    ) {
        if (/education|教育/i.test(line)) {
            return "education";
        }
        if (/project|项目/i.test(line)) {
            return "project";
        }
        if (/certific|证书/i.test(line)) {
            return "certification";
        }
        return "work";
    }
    return undefined;
}

function labeledExperience(
    line: string,
    label: RegExpMatchArray | null,
    next: string | undefined,
    page: number,
    folder: boolean,
) {
    if (
        label &&
        (/^(project|personal project|independent project|项目|个人项目)$/i.test(label[1]!) ||
            (folder && /^(role|title|degree|职位|学位)$/i.test(label[1]!)))
    ) {
        const company = next?.match(/^(?:company|organization|school|employer|公司|学校|组织)[:：]\s*(.+)$/i);
        if (company || /project|项目/i.test(label[1]!)) {
            let kind;
            if (/project|项目/i.test(label[1]!)) {
                kind = "project";
            } else if (/degree|学位/i.test(label[1]!)) {
                kind = "education";
            } else {
                kind = "work";
            }
            const fields = { kind, title: label[2], organization: company?.[1] ?? null, start: "", end: "" };
            const parsed = schema.experiences.element.safeParse({
                fields,
                page,
                quote: company ? line + " " + next : line,
                bullets: [],
            });

            if (parsed.success) {
                return { role: parsed.data, consumeNext: !!company };
            }
        }
    }
    return undefined;
}

function contactLine(line: string, page: number, contact: DraftTarget["contact"]) {
    const email = line.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0];
    const linkedIn = line.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[^\s|]+/i)?.[0];
    if (email || linkedIn) {
        contact("email", email, page);
        contact("linkedIn", linkedIn, page);
        return true;
    }
    if (/^\+?[\d (][\d ()-]{6,}\d$/.test(line) && !/^\d{4}\s*-\s*\d{4}$/.test(line)) {
        contact("phone", line, page);
        return true;
    }

    return false;
}

export function readText(pages: string[], folder: boolean, { draft, contact, skill }: DraftTarget) {
    let role: (typeof draft)["experiences"][number] | undefined;
    let skills = false;
    let sectionKind: EntryKind = "work";
    for (const [i, pageText] of pages.entries()) {
        const page = i + 1;
        const lines = pageText.split(/\r?\n/);
        for (let index = 0; index < lines.length; index++) {
            const raw = lines[index]!;
            const line = raw
                .trim()
                .replace(/^#+\s*/, "")
                .replaceAll("**", "")
                .trim();
            if (!line) {
                continue;
            }
            const label = line.match(/^([^:：]{1,24})[:：]\s*(.+)$/);
            const field =
                label &&
                (Object.keys(contacts) as Contact[]).find((k) => contacts[k].toLowerCase() === label[1]!.toLowerCase());
            if (field) {
                contact(field, label[2], page);
                continue;
            }

            const kind = heading(line);
            if (kind) {
                sectionKind = kind;
                skills = false;
                role = undefined;
                continue;
            }

            const entry = labeledExperience(line, label, lines[index + 1]?.trim(), page, folder);
            if (entry && draft.experiences.length < 40) {
                role = entry.role;
                draft.experiences.push(role);
                skills = false;
                if (entry.consumeNext) {
                    index++;
                }
                continue;
            }
            const section = line.match(/^(skills?|technologies|技能|技术栈)(?:[:：]\s*|$)(.*)$/i);
            if (section) {
                skills = true;
                role = undefined;
            }
            const bullet = line.match(/^[-*•▪–]\s*(.+)/);
            if (role && hasHighlights(role.fields) && bullet) {
                const statement = bullet[1]!.trim();
                if (statement.length <= 1500 && role.bullets.length < 40) {
                    role.bullets.push({ statement, page, tags: [] });
                } else {
                    draft.skipped++;
                }
                continue;
            }

            if (contactLine(line, page, contact)) {
                continue;
            }
            const parts = line.split(/\s+(?:at|@|[-–—|·])\s+|\s*\|\s*/i);
            if (!section && parts.length >= 2 && !/^\d{4}/.test(parts[0]!)) {
                const duration =
                    parts
                        .slice(2)
                        .join(" ")
                        .match(/\d{4}-\d{2}|present/gi) ?? [];
                const fields = {
                    kind: sectionKind,
                    title: parts[0]!,
                    organization: parts[1],
                    start: duration[0] ?? "",
                    end: duration[1]?.toLowerCase() ?? "",
                };
                const parsed = schema.experiences.element.safeParse({ fields, quote: line, page, bullets: [] });
                role = parsed.data;
                if (role && draft.experiences.length < 40) {
                    draft.experiences.push(role);
                } else {
                    draft.skipped++;
                }
                skills = false;
                continue;
            }
            if (skills) {
                const type = section?.[1]?.toLowerCase() === "technologies" ? "technology" : "skill";
                for (const name of names(section?.[2] ?? bullet?.[1] ?? line)) {
                    skill(name, type, page);
                }
            } else if (
                (!folder || /r[ée]sum[ée]|\bcv\b|简历/i.test(draft.file)) &&
                !draft.contacts.length &&
                !role &&
                /^[\p{L}.'-]+(?: [\p{L}.'-]+){1,3}$/u.test(line)
            ) {
                contact("fullName", line, page);
            } else {
                draft.skipped++;
            }
        }
    }
}
