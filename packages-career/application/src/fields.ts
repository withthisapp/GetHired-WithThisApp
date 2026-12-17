/**
 * @author GetHired Contributers
 * @package Career Application
 * @namespace Root
 * @description Fields
 */

import { contacts, contactLimit, type Contact, type Details } from "@get-hired/career-profile";
import { questionKey, type SavedAnswer } from "@get-hired/career-profile/answers";
import type { HistoryEntry, Materials } from "./index.ts";

export type Mapping = Contact | "question" | "preference" | "manual" | { answerId: string };
export type Remember = Contact | "shared" | "job";
export function contactMapping(mapping?: Mapping) {
    return typeof mapping === "string" && Object.hasOwn(contacts, mapping) ? mapping as Contact : undefined;
}
export type HistoryKind = HistoryEntry["kind"];
export type AddRow = { id: string; section: HistoryKind; count: number };
export interface Field {
    section?: HistoryKind;
    row?: number;
    limit?: number;
    id: string;
    label: string;
    hint?: string;
    kind: string;
    autocomplete: string;
    options: { text: string; value: string }[];
}

const standard = new Map<string, Contact>([
    ["name", "fullName"], ["given-name", "firstName"], ["family-name", "lastName"],
    ["email", "email"], ["tel", "phone"], ["address-level2", "city"], ["address-level1", "region"],
    ["country", "country"], ["country-name", "country"], ["postal-code", "postalCode"],
]);
const common = new Map<string, Contact>([
    ["first name", "firstName"], ["last name", "lastName"], ["full name", "fullName"],
    ["email", "email"], ["email address", "email"], ["phone", "phone"], ["phone number", "phone"],
    ["city", "city"], ["state", "region"], ["country", "country"], ["postal code", "postalCode"],
    ["zip code", "postalCode"], ["linkedin", "linkedIn"], ["linkedin url", "linkedIn"], ["website", "website"],
]);

// Never send protected fields to matching or drafting. Only a dedicated
// per-field confirmation may write an eligibility or compensation answer.
export function privacy(field: Pick<Field, "label" | "hint">) {
    const text = (field.label + " " + (field.hint ?? "")).toLowerCase().replace(/[_-]/g, " ");
    if (/gender|sex|race|racial|ethnic|veteran|disabil|religio|pronoun|identity|\bage\b|birth|medical|health|accommodation|criminal|convict|equal opportunity|consent|certif|agree|attest|acknowledge|declar|signature|i confirm|i understand|under penalty|self.identif|voluntary|accep(t|tance).*terms|terms of|privacy|disclosure|diversity|passw|login|verification|ssn|social security|passport|visa (number|id)|permit (number|id)|national id|bank|credit card|tax id|citizen|nationality|clearance|性别|签证号码|残疾|种族|身份|年龄|工资卡|密码|籍贯|民族|声明|签名|同意/.test(text)) return "manual";
    if (/visa|sponsor|work permit|authori[sz].*work|work authori[sz]|eligib.*work|right to work|legally.*work|compensation|salary|wage|\bpay\b|income|薪资|薪酬|签证|工资|赞助|工作许可/.test(text)) return "review";
    if (/permit|authori[sz]|eligib|legally|permanent residen[tc]|residency status|work status|work in (the|this)|immigra|授权/.test(text)) return "manual";
}

export function jobQuestion(label: string) {
    return /why\b|this (job|position|role|company|opportunity)|our (company|team)|join us|cover letter|为什么|本公司|本岗位/i.test(label);
}

export function savedForField(field: Field, answers: SavedAnswer[], jobId?: string, mapping?: Mapping) {
    if (field.section || privacy(field) === "manual" || skillMenu(field) || contactMapping(mapping)) return;
    const review = privacy(field) === "review";
    const key = questionKey(field.label);
    const exact = answers.filter(a => a.review === review && questionKey(a.question) === key);
    const specific = jobId && exact.find(a => a.jobId === jobId);
    if (specific) return specific;
    if (jobQuestion(field.label)) return;
    return exact.find(a => !a.jobId) ?? (!review && typeof mapping === "object" ?
        answers.find(a => !a.review && !a.jobId && a.id === mapping.answerId) : undefined);
}

export function localMapping(field: Field): Contact | "manual" | undefined {
    const label = field.label.toLowerCase().replace(/\*/g, "").trim();
    if (privacy(field)) return "manual";
    if (field.section || field.kind === "textarea") return undefined;
    return standard.get(field.autocomplete) ?? common.get(label);
}

export function skillMenu(field: Field) {
    return field.kind === "select" && !localMapping(field) &&
        /technolog|skill|framework|tool|programming|database|技术|技能|编程/i.test(field.label);
}

export function suggestedValue(field: Field, contact: string) {
    const value = contact.trim();
    if (field.kind !== "select" || !value) return value;
    const exact = field.options.filter(o => [o.text, o.value].some(v => v.trim().toLowerCase() === value.toLowerCase()));
    return exact.length === 1 ? exact[0].text : "";
}

export function historyValue(field: Field, entry: HistoryEntry) {
    if (field.section !== entry.kind || localMapping(field) === "manual") return "";
    const name = field.label.toLowerCase().replace(/[＊*#:]/g, "").replace(/\s+\d+$/, "").replace(/\s+/g, " ").trim();
    let value: string | null | undefined;
    if (/^(company( name)?|employer( name)?|organization( name)?|公司名称)$/.test(name)) value = entry.organization;
    else if (entry.kind === "education" && /^(school( or university)?|university|institution)( name)?$/.test(name)) value = entry.organization;
    else if (entry.kind === "education" && /^(degree|qualification)$/.test(name)) value = entry.title;
    else if (entry.kind === "education" && /^(major|field of study|area of study)$/.test(name)) value = entry.area;
    else if (entry.kind === "education" && /^(gpa|grade)$/.test(name)) value = entry.score;
    else if (entry.kind === "project" && /^(project )?(name|title)$/.test(name)) value = entry.title;
    else if (entry.kind === "project" && /^(project )?(url|link|website)$/.test(name)) value = entry.url;
    else if (/^(job title|position( title)?|title|role|职位)$/.test(name)) value = entry.kind === "project" ? entry.role : entry.title;
    else if (/^(location|city, state)$/.test(name)) value = entry.location;
    else if (/^((job|role|project|work) )?(description|responsibilities|summary|duties|工作描述)$/.test(name)) {
        const lines = entry.description.split("\n");
        const limit = Math.min(5000, field.limit ?? 5000);
        value = "";
        for (const line of lines) {
            const next: string = value ? value + (field.kind === "textarea" ? "\n" : " ") + line : line;
            if (next.length <= limit) value = next;
        }
    } else if (/^(from|to|start|end|graduation)( date| month| year)?$/.test(name)) {
        const month = /^(from|start)/.test(name) ? entry.start : entry.end;
        if (!month || month === "present") return "";
        value = name.endsWith("year") ? month.slice(0, 4) : name.endsWith("month") ? month.slice(5) : month;
        if (name.endsWith("month") && field.kind === "select") {
            const date = new Date(month + "-01T00:00Z");
            for (const format of ["long", "short"] as const) {
                const option = suggestedValue(field, date.toLocaleString("en-US", { month: format, timeZone: "UTC" }));
                if (option) return option;
            }
            return suggestedValue(field, value) || suggestedValue(field, String(Number(value)));
        }
    }
    return value && value.length <= Math.min(field.limit ?? 5000, 5000) ? suggestedValue(field, value) : "";
}

// Resolve from the current field on every write. A model can narrow the
// available actions, but it cannot relax a local restriction.
export function fieldPolicy(field: Field, match?: Mapping) {
    const local = localMapping(field);
    const mapping = local ?? match;
    const protectedField = privacy(field);
    const review = protectedField === "review" && !field.section;
    const manual = mapping === "manual" && !review || field.kind === "select" && mapping === "question";
    const contact = contactMapping(mapping);
    const skill = skillMenu(field);
    const allowAI = !field.section && !protectedField && !manual && !local;
    const allowDraft = allowAI && field.kind !== "select" && (mapping === "question" || !mapping);
    const memoryScopes: Remember[] = [];
    if (!field.section && !manual && !skill) {
        if (contact) memoryScopes.push(contact);
        else {
            if (!jobQuestion(field.label)) memoryScopes.push("shared");
            memoryScopes.push("job");
        }
    }
    const limit = Math.min(5000, field.limit ?? 5000);
    function valid(value: string) { return !!value.trim() && value.length <= limit; }
    return {
        mapping, contact, skill, manual, review, memoryScopes,
        allowMatch: allowAI && !skill && !mapping,
        allowDraft, showDraft: allowDraft && (mapping === "question" || field.kind === "textarea"),
        canSave(scope: Remember, value: string, jobId?: string) {
            return memoryScopes.includes(scope) && valid(value) && (scope !== "job" || !!jobId) &&
                (!contact || value.length <= contactLimit);
        },
        canFill(value: string, confirmed = false) {
            return !manual && (!review || confirmed) && valid(value);
        },
        canBatch(value: string, saved?: SavedAnswer, pending?: Remember) {
            return !manual && !review && !saved && !pending && valid(value);
        },
    };
}

export function suggestField(field: Field, match: Mapping | undefined, edit: string | undefined,
    rows: Record<string, number>, answers: SavedAnswer[], job?: Materials, details?: Details | null) {
    const policy = fieldPolicy(field, match);
    const { mapping, contact } = policy;
    const group = field.section + "-" + field.row;
    const entries = job?.history.filter(e => e.kind === field.section) ?? [];
    const index = rows[group] ?? field.row ?? 0;
    const entry = entries[index];
    const saved = savedForField(field, answers, job?.id, mapping);
    const skillList = job && /^(technical )?skills\s*\*?$/i.test(field.label) && field.kind !== "select";
    const value = edit ?? (saved ? suggestedValue(field, saved.answer) : entry ? historyValue(field, entry) :
        contact ? suggestedValue(field, details?.[contact] ?? "") : skillList ? job.skills.join(", ") : "");
    return { field, policy, value, group, index, entries, saved };
}
