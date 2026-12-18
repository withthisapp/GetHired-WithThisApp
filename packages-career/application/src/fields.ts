/**
 * @author GetHired Contributers
 * @package Career Application
 * @namespace Root
 * @description Fields
 */

import { applicationFields as contacts, contactLimit, type ApplicationKey as Contact, type Details } from "@get-hired/career-profile";
import { defaultLifetime, memoryIssue, questionKey, type Lifetime, type SavedAnswer } from "@get-hired/career-profile/answers";
import { countryName, countryRecord, preference, sponsorship, type ContextDecision } from "./preferences.ts";
import type { Application, HistoryEntry, Materials } from "./index.ts";

export type Mapping = Contact | "fact" | "companyPreference" | "jobPreference" | "temporaryPreference" | "ask" | "question" | "preference" | "manual" | { answerId: string; confirm?: true; convert?: true };
export type Remember = Contact | "shared" | "company" | "job";
export function contactMapping(mapping?: Mapping) {
    return typeof mapping === "string" && Object.hasOwn(contacts, mapping) ? mapping as Contact : undefined;
}
export type HistoryKind = HistoryEntry["kind"];
export type AddRow = { id: string; section: HistoryKind; count: number };
export const columns = ["organization", "title", "area", "score", "role", "url", "location", "description",
    "start date", "start month", "start year", "end date", "end month", "end year", "current position"] as const;
export interface FieldDecision {
    context?: ContextDecision;
    confidence: number;
    scope?: "shared" | "company" | "job" | "dependent";
    lifetime?: Lifetime;
    column?: typeof columns[number];
    cached?: boolean;
    reuse?: number;
    relation?: "equivalent" | "convertible" | "context_dependent" | "different" | "insufficient_evidence";
    source?: "saved_answer" | "profile_detail" | "verified_experience" | "deterministic_calculation" | "sol_generation" | "ask_user" | "manual_only";
    sourceConfidence?: number;
}
export interface Field {
    decision?: FieldDecision;
    custom?: boolean;
    letter?: boolean;
    required?: boolean;
    help?: string;
    group?: string;
    siteOnly?: boolean;
    phoneCountry?: boolean;
    hasPortfolio?: boolean;
    source?: string;
    unverified?: boolean;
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
    ["preferred first name", "preferredName"], ["preferred name", "preferredName"], ["prefix", "prefix"],
    ["address line 1", "street"], ["street address", "street"], ["country phone code", "phoneCountry"],
    ["phone extension", "extension"], ["current location", "fullLocation"], ["location (city)", "fullLocation"],
    ["location", "fullLocation"], ["github url", "github"], ["github", "github"], ["portfolio url", "portfolio"],
    ["portfolio", "portfolio"], ["other website", "otherWebsite"], ["current company", "currentCompany"],
    ["current employer", "currentCompany"], ["current job title", "currentJobTitle"], ["current title", "currentJobTitle"],
    ["years of experience", "yearsExperience"], ["earliest start date", "startDate"], ["job search status", "searchStatus"],
    ["from where do you intend to work?", "workLocation"], ["preferred work location", "workLocation"],
    ["preferred work arrangement", "workMode"], ["are you willing to relocate?", "relocation"],
    ["commute preference", "commute"], ["referrer name", "referrer"], ["application source", "source"],
    ["given name", "firstName"], ["family name", "lastName"], ["surname", "lastName"],
    ["mobile phone", "phone"], ["state / province", "region"], ["linkedin profile", "linkedIn"],
    ["first name", "firstName"], ["last name", "lastName"], ["full name", "fullName"],
    ["email", "email"], ["email address", "email"], ["phone", "phone"], ["phone number", "phone"],
    ["city", "city"], ["state", "region"], ["country", "country"], ["postal code", "postalCode"],
    ["zip code", "postalCode"], ["linkedin", "linkedIn"], ["linkedin url", "linkedIn"], ["website", "website"],
]);

// Ordinary matching, learning and drafting exclude protected fields.
// Explicit profile rules are checked separately at write time.
export function privacy(field: Pick<Field, "label" | "hint" | "help" | "group" | "siteOnly">) {
    if (field.siteOnly) return "manual";
    const text = [field.label, field.hint, field.group, field.help].join(" ").toLowerCase().replace(/[_-]/g, " ");
    if (/hispanic|latino|gender|sex|race|racial|ethnic|veteran|disabil|religio|pronoun|identity|\bage\b|birth|medical|health|accommodation|criminal|convict|equal opportunity|consent|certif|agree|attest|acknowledge|declar|signature|i confirm|i understand|under penalty|self.identif|voluntary|accep(t|tance).*terms|terms of|privacy|disclosure|diversity|passw|login|verification|security question|access code|one time code|api key|secret key|\botp\b|验证码|ssn|social security|passport|visa (number|id)|permit (number|id)|national id|bank|credit card|tax id|citizen|nationality|clearance|性别|签证号码|残疾|种族|身份|年龄|工资卡|密码|籍贯|民族|声明|签名|同意/.test(text)) return "manual";
    if (/currently employed by|current .+ agency|ever worked for|previously (worked|employed)|visa|spons[eo]r|work permit|authori[sz].*work|work authori[sz]|eligib.*work|right to work|legally.*work|compensation|salary|\bctc\b|cost to company|wage|\bpay\b|income|薪资|薪酬|签证|工资|赞助|工作许可/.test(text)) return "review";
    if (/permit|authori[sz]|eligib|legally|permanent residen[tc]|residency status|work status|work in (the|this)|immigra|授权/.test(text)) return "manual";
}

export function jobQuestion(label: string) {
    return /ever worked|previously (worked|employed)|\breferr|how did you hear|why\b|this (job|position|role|company|opportunity)|our (company|team)|join us|cover letter|为什么|本公司|本岗位/i.test(label);
}

function jobPreference(contact?: Contact) {
    return contact === "workLocation" || contact === "commute" || contact === "relocation" || contact === "workMode" ||
        contact === "source" || contact === "referrer" || contact === "startDate";
}

type Context = { employer: string; location?: string };

export function companyKey(job?: Context) {
    const employer = job?.employer.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    return employer && !/^(unknown|company|confidential|n\/a|employer|undisclosed)$/.test(employer) ? employer : undefined;
}

function locationBound(text: string) {
    return /\b(relocat\w*|commut\w*|hybrid|on[ -]?site|in[ -]?office|(?<!microsoft )office|remote|travel|work location|days? (per|a|each) week)\b|通勤|搬迁|到岗|出差|远程/i.test(text);
}

// Keep context local. A different office, schedule or qualifying instruction
// must not inherit a generic yes/no answer, even if the label is identical.
export function answerCondition(field: Field, job?: Context, jobOnly = false) {
    const parts = [field.group, field.help].filter(Boolean).map(s => questionKey(s!))
        .filter(s => s && s !== questionKey(field.label));
    if (!jobOnly && locationBound([field.label, ...parts].join(" "))) {
        if (!job?.location?.trim()) return undefined;
        parts.unshift(questionKey(job.location));
    }
    return parts.join(" · ");
}

// A follow-up without its preceding answer has no standalone meaning.
function dependent(field: Pick<Field, "label" | "group" | "help" | "decision">) {
    return field.decision?.scope === "dependent" ||
        /\bif (?:yes|no|so|other|selected)\b|other[,: ]+please specify|如(?:选|果选择)[是否]/i.test([field.label, field.group, field.help].join(" "));
}

export function semanticCandidate(item: SavedAnswer) {
    return !item.review && !item.jobId && !item.company && !item.condition && !memoryIssue(item) &&
        !dependent({ label: item.question }) && !locationBound(item.question) && !jobQuestion(item.question) && !privacy({ label: item.question });
}

// Only an explicit change of calendar weeks to days (or the inverse) can
// be computed here. Business days and rounded durations need an applicant.
export function comparisonKind(field: Field, question: string): "equivalent" | "convertible" | undefined {
    if (dependent(field) || jobQuestion(field.label) || answerCondition(field) !== "" || privacy(field)) return;
    const units = (label: string) => Array.from(label.toLowerCase().matchAll(/\b(hour|day|week|month|year)s?\b|小时|天|周|月|年/g),
        match => match[1] ?? match[0]).sort().join(",");
    const from = units(question), to = units(field.label);
    const business = /business|working|workdays?|weekdays?|工作日/i;
    if (business.test(question) !== business.test(field.label)) return;
    if (from === to) return "equivalent";
    if (!["text", "number", "select"].includes(field.kind) ||
        /business|working|workdays?|weekdays?|per (day|week)|工作日/i.test(question + " " + field.label)) return;
    if (from === "week" && to === "day" || from === "day" && to === "week") return "convertible";
}

function savedValue(field: Field, saved: SavedAnswer, mapping?: Mapping) {
    if (questionKey(saved.question) === questionKey(field.label)) return suggestedValue(field, saved.answer);
    if (typeof mapping !== "object" || mapping.answerId !== saved.id || !semanticCandidate(saved)) return "";
    const kind = comparisonKind(field, saved.question);
    if (!mapping.convert) return kind === "equivalent" ? suggestedValue(field, saved.answer) : "";
    if (kind !== "convertible" || !/^\d+$/.test(saved.answer.trim())) return "";
    const count = Number(saved.answer);
    const result = /\bweeks?\b/i.test(saved.question) ? count * 7 : count / 7;
    return Number.isSafeInteger(count) && Number.isSafeInteger(result) ? suggestedValue(field, String(result)) : "";
}

export function memoryTarget(field: Field, answers: SavedAnswer[], scope: Remember, jobId?: string,
    job?: Context, mapping?: Mapping) {
    const condition = answerCondition(field, job, scope === "job");
    const company = scope === "company" ? companyKey(job) : undefined;
    if (condition === undefined || scope === "company" && !company || scope === "job" && !jobId) return;
    const review = privacy(field) === "review";
    const key = questionKey(field.label);
    const exact = answers.find(a => a.review === review && questionKey(a.question) === key &&
        a.jobId === (scope === "job" ? jobId : undefined) && a.company === company && (a.condition ?? "") === condition);
    const semantic = scope === "shared" && typeof mapping === "object" ?
        answers.find(a => a.id === mapping.answerId && semanticCandidate(a) && !mapping.convert && comparisonKind(field, a.question) === "equivalent") : undefined;
    return { company, condition, previous: exact ?? semantic };
}

export function savedForField(field: Field, answers: SavedAnswer[], jobId?: string, mapping?: Mapping, job?: Context) {
    const contact = contactMapping(mapping);
    if (mapping === "manual" || dependent(field) || field.section || privacy(field) === "manual" || skillMenu(field) || contact && !jobPreference(contact)) return;
    const specific = memoryTarget(field, answers, "job", jobId)?.previous;
    if (specific) return specific;
    if (field.decision?.scope === "job" || mapping === "question" || mapping === "jobPreference" || jobQuestion(field.label) || privacy(field) === "review" && /visa|sponsor|work|permit|授权|许可|签证/i.test(field.label)) return;
    const company = memoryTarget(field, answers, "company", jobId, job)?.previous;
    if (company) return company;
    if (contact || field.decision?.scope === "company" || mapping === "companyPreference") return;
    const shared = memoryTarget(field, answers, "shared", jobId, job, mapping)?.previous;
    if (shared) return shared;
    // A converted suggestion can be read but never edited in the original unit.
    if (typeof mapping === "object" && mapping.convert)
        return answers.find(item => item.id === mapping.answerId && !!savedValue(field, item, mapping));
}

export function memoryAdvice(field: Field, mapping?: Mapping) {
    const contact = contactMapping(mapping);
    const decision = field.decision;
    const duration = decision?.lifetime ?? (mapping === "temporaryPreference" ? "90" : defaultLifetime(field.label));
    const scope: Remember = privacy(field) || jobQuestion(field.label) || mapping === "jobPreference" || mapping === "question" ||
        contact === "source" || contact === "referrer" || decision?.scope === "job" || decision?.scope === "dependent" ||
        !decision?.scope && field.kind === "textarea" && (!mapping || mapping === "ask") ? "job" :
        mapping === "companyPreference" || decision?.scope === "company" || locationBound(field.label) || contact === "workLocation" ? "company" : contact ?? "shared";
    const reason = scope === "company" ? "Workplace or employer-specific preference" :
        scope === "job" ? "Depends on this application" : contact ? "Personal details" :
        duration !== "always" ? "May change over time" : mapping === "fact" ? "Reusable fact" : "General preference";
    return { scope, reason, duration };
}

// Panel edits and trusted site changes use the same decision. Never widen a
// scoped answer just because the job or its employer could not be identified.
export function automaticMemory(field: Field, policy: ReturnType<typeof fieldPolicy>, value: string,
    job?: Context & { id: string }, saved?: SavedAnswer) {
    if (dependent(field) || policy.manual || policy.review || field.unverified || typeof policy.mapping === "object" && policy.mapping.confirm) return;
    const advice = memoryAdvice(field, policy.mapping);
    const preferred = saved ? saved.jobId ? "job" : saved.company ? "company" : "shared" : advice.scope;
    const allowed = (scope: Remember) => policy.canSave(scope, value, job?.id, job);
    if (allowed(preferred)) return preferred;
    if (preferred === "company" && allowed("job")) return "job";
}

export function localMapping(field: Field): Contact | "manual" | undefined {
    const label = field.label.toLowerCase().replace(/[＊*✱]/g, "").trim();
    if (privacy(field)) return "manual";
    if (field.section || field.kind === "textarea") return undefined;
    if (label === "name" && /^(name|_systemfield_name) /i.test(field.hint ?? "")) return "fullName";
    if (field.phoneCountry) return "phoneCountry";
    if (/^how did you (hear|learn|find out) about .{1,100}\?$/.test(label)) return "source";
    return common.get(label) ?? standard.get(field.autocomplete);
}

// Exact identity controls and explicit browser tokens can be filled immediately.
// The wider alias table is only a fallback without an online classification.
function direct(field: Field, local?: Contact | "manual") {
    return !!local && (local === "manual" || field.phoneCountry || standard.get(field.autocomplete) === local ||
        !jobPreference(local) && field.label.trim().toLowerCase() === contacts[local].toLowerCase() ||
        ["firstName", "lastName", "fullName", "email", "phone", "city", "region", "country", "postalCode", "fullLocation", "workLocation", "source"].includes(local));
}

export function skillMenu(field: Field) {
    return field.kind === "select" && !localMapping(field) &&
        /technolog|skill|framework|tool|programming|database|技术|技能|编程/i.test(field.label);
}

// Only public option categories may be resolved by Luna. Compare with
// the applicant's preference locally, after classification.
export const categories = {
    source: ["LinkedIn", "Indeed", "GitHub", "Company website", "Referral"],
    workMode: ["Remote", "Hybrid", "On-site"],
};
export function optionCategory(field: Field, mapping?: Mapping) {
    const key = mapping ?? localMapping(field);
    return field.kind === "select" && field.options.length && field.options.length <= 30 &&
        (key === "source" || key === "workMode") ? key : undefined;
}

export function placeKey(text: string) {
    const regions = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia".toLowerCase().split("|");
    const codes = "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(" ");
    return text.toLowerCase().replace(/\b(united states( of america)?|u\.?s\.?a?)\b\.?/g, "us")
        .replace(/[()]/g, "").replace(/\s*\+\s*/g, "+").split(",").map(p => {
            const part = p.trim();
            return codes[regions.indexOf(part)] ?? part;
        }).join(",");
}

export function suggestedValue(field: Field, contact: string) {
    const value = contact.trim();
    if (field.kind !== "select" || !value || field.custom && !field.options.length) return value;
    const exact = field.options.filter(o => [o.text, o.value].some(v => v.trim().toLowerCase() === value.toLowerCase()));
    if (exact.length) return exact.length === 1 ? exact[0].text : "";
    const key = localMapping(field);
    if (key !== "country" && key !== "region" && key !== "phoneCountry") return "";
    const aliases = field.options.filter(o => placeKey(o.text) === placeKey(value));
    return aliases.length === 1 ? aliases[0].text : "";
}

export function historyValue(field: Field, entry: HistoryEntry) {
    if (field.section !== entry.kind || localMapping(field) === "manual") return "";
    const column = field.decision?.column;
    const name = column ?? field.label.toLowerCase().replace(/[＊*#:]/g, "").replace(/\s+\d+$/, "").replace(/\s+/g, " ").trim();
    let value: string | null | undefined;
    if (column === "title" || column === "role" || column === "organization" || column === "location" ||
        column === "url" || column === "score" || column === "area") value = entry[column];
    else if (entry.kind === "work" && /^(i )?(currently work here|current position)$/.test(name)) value = entry.end === "present" ? "Yes" : "No";
    else if (/^(company( name)?|employer( name)?|organization( name)?|公司名称)$/.test(name)) value = entry.organization;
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
        if (value === month && /mm\s*\/\s*yyyy/i.test(field.hint ?? "")) value = month.slice(5) + "/" + month.slice(0, 4);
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
    const fixed = direct(field, local);
    const mapping = !privacy(field) && !field.section && field.kind === "textarea" && /^additional information$/i.test(field.label) ?
        "question" : fixed ? local : dependent(field) ? "ask" : match ?? local;
    const protectedField = privacy(field);
    const review = protectedField === "review" && !field.section;
    const manual = mapping === "manual" && !review || field.kind === "select" && mapping === "question";
    const contact = contactMapping(mapping);
    const skill = skillMenu(field);
    const allowAI = !field.section && !protectedField && !manual && !fixed;
    const allowDraft = allowAI && field.kind !== "select" && (mapping === "question" || !mapping);
    const memoryScopes: Remember[] = [];
    if (!field.section && !manual && !skill && !dependent(field)) {
        if (contact) {
            memoryScopes.push(contact);
            if (jobPreference(contact)) {
                if (!jobQuestion(field.label)) memoryScopes.push("company");
                memoryScopes.push("job");
            }
        } else {
            if (!jobQuestion(field.label) && !review && mapping !== "jobPreference") memoryScopes.push("company");
            if (!jobQuestion(field.label) && mapping !== "jobPreference" && !(review && /visa|sponsor|work|permit|授权|许可|签证/i.test(field.label))) memoryScopes.push("shared");
            memoryScopes.push("job");
        }
    }
    const limit = Math.min(5000, field.limit ?? 5000);
    function valid(value: string) { return !!value.trim() && value.length <= limit; }
    return {
        mapping, contact, skill, manual, review, memoryScopes,
        allowMatch: mapping !== "question" && !match && !fixed && !protectedField && !skill && !field.decision && !dependent(field),
        allowDraft, showDraft: allowDraft && (mapping === "question" || field.kind === "textarea"),
        canSave(scope: Remember, value: string, jobId?: string, job?: Context) {
            return (field.decision?.scope !== "job" || scope === "job") &&
                (field.decision?.scope !== "company" || scope === "company" || scope === "job") &&
                memoryScopes.includes(scope) && valid(value) && (scope !== "job" || !!jobId) &&
                (scope !== "company" || !!jobId && !!companyKey(job)) &&
                (scope !== "shared" && scope !== "company" || answerCondition(field, job) !== undefined) &&
                (!contact || value.length <= contactLimit);
        },
        canFill(value: string, confirmed = false) {
            return !manual && (!review || confirmed) && valid(value);
        },
        canBatch(value: string, saved?: SavedAnswer, pending?: Remember, reuse = false) {
            if (typeof mapping === "object" && (mapping.confirm || !saved)) return false;
            if (saved) {
                if (!reuse || saved.review || memoryIssue(saved) || dependent(field) || savedValue(field, saved, mapping) !== value) return false;
                if (field.kind === "number" && !/^-?\d+(\.\d+)?$/.test(value)) return false;
            }
            // Category uncertainty cannot invalidate an independently verified
            // exact answer. Unmatched values still require an explicit edit.
            return (mapping !== "ask" || !!saved && questionKey(saved.question) === questionKey(field.label)) &&
                !manual && !review && !pending && !field.unverified && valid(value);
        },
    };
}

function professional(key: Contact, history: HistoryEntry[]) {
    const roles = history.filter(e => e.kind === "work");
    const current = roles.filter(e => e.end === "present");
    if (key === "currentCompany" || key === "currentJobTitle")
        return current.length === 1 ? (key === "currentCompany" ? current[0].organization : current[0].title) ?? "" : "";
    if (key !== "yearsExperience" || !roles.length || roles.some(e => !e.start || !e.end)) return "";
    const month = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
    const now = month(new Date().toISOString().slice(0, 7));
    const periods = roles.map(e => [month(e.start), e.end === "present" ? now : Math.min(now, month(e.end))])
        .sort(([a], [b]) => a - b);
    let months = 0, last = 0;
    for (const [start, end] of periods) {
        months += Math.max(0, end - Math.max(last, start));
        last = Math.max(last, end);
    }
    return months ? String(Math.floor(months / 12)) : "";
}

function reminder(field: Field, details?: Details | null, employer = "") {
    const text = field.label.toLowerCase().replace(/\bu\.?s\.?a?\b\.?|united states of america/g, "united states");
    if (/without|not |no |except|unless|compensation|salary|citizen/i.test(text)) return "";
    const rows = details?.eligibility?.filter(row => {
        const country = countryName(row.country).toLowerCase();
        return country.length > 2 && (" " + text.replace(/[^\p{L} ]/gu, " ") + " ").includes(" " + country + " ");
    });
    if (rows?.length !== 1 || !details) return "";
    const match = countryRecord(details, rows[0].country, employer);
    if (match.issue || match.row !== rows[0]) return "";
    if (/sponsor/.test(text) && !/authori[sz]|eligible/.test(text)) {
        const now = /now|currently|today/.test(text);
        const later = /future|later/.test(text);
        if (now !== later) return (now ? rows[0].sponsorshipNow : rows[0].sponsorshipLater) ?? "";
        return sponsorship(rows[0]).value;
    }
    return /authori[sz]ed to work|right to work/.test(text) && !/sponsor|visa/.test(text) ? rows[0].authorized : "";
}

export function profileSuggestion(field: Field, details: Details, job?: Application) {
    const rule = preference(field, details, job);
    if (!rule) return;
    const value = field.kind === "select" && field.options.length ?
        suggestedValue({ ...field, options: field.options.map(o => ({ text: o.text, value: o.text })) }, rule.value) :
        suggestedValue(field, rule.value);
    if (value.length > (field.limit ?? 5000) || field.kind === "number" && !/^\d+(\.\d+)?$/.test(value)) return;
    return { ...rule, value };
}

export function suggestField(field: Field, match: Mapping | undefined, edit: string | undefined,
    rows: Record<string, number>, answers: SavedAnswer[], job?: Materials, details?: Details | null, history?: HistoryEntry[]) {
    const policy = fieldPolicy(field, match);
    const { mapping, contact } = policy;
    const group = field.section + "-" + field.row;
    const entries = (job?.history ?? history)?.filter(e => e.kind === field.section) ?? [];
    const index = rows[group] ?? field.row ?? 0;
    const entry = entries[index];
    const saved = savedForField(field, answers, job?.id, mapping, job);
    const skillList = job && /^(technical )?skills\s*\*?$/i.test(field.label) && field.kind !== "select";
    const defaults: Details = {
        fullName: details?.firstName && details.lastName ? details.firstName + " " + details.lastName : "",
        fullLocation: details?.city ? [details.city, details.region, details.country].filter(Boolean).join(", ") : "",
        portfolio: details?.website, otherWebsite: details?.portfolio || !field.hasPortfolio ? details?.website : undefined,
    };
    const fromHistory = field.decision?.source === "verified_experience" || field.decision?.source === "deterministic_calculation";
    const raw = contact === "source" && (field.source || job?.channel) ? (field.source || job?.channel)! : contact ?
        details?.[contact] || defaults[contact] || (fromHistory || !field.decision?.source ? professional(contact, history ?? job?.history ?? []) : "") :
        policy.review ? reminder(field, details, job?.employer) : /^notice period\??$/i.test(field.label) ? details?.noticePeriod ?? "" : "";
    const issue = saved && memoryIssue(saved);
    const staleDate = contact === "startDate" && /^\d{4}-\d\d-\d\d$/.test(raw) && new Date(raw + "T23:59:59.999").getTime() < Date.now();
    const rule = details && !saved ? profileSuggestion(field, details, job) : undefined;
    const value = edit ?? (rule?.value || (issue || policy.manual || mapping === "ask" && !saved ? "" : saved ? savedValue(field, saved, mapping) : staleDate ? "" : entry ? historyValue(field, entry) :
        raw ? suggestedValue(field, raw) : skillList ? job.skills.join(", ") : ""));
    return { field, policy, rule, value, group, index, entries, saved, raw, issue, staleDate };
}
