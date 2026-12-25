/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Fields
 */

import { applicationFields as contacts, type ApplicationKey as Contact } from "@get-hired/career-profile";
import type { Lifetime, FactMeaning } from "@get-hired/career-profile/answers";
import type { QuestionnaireFact } from "@get-hired/career-profile";
import { documentBudget, type HistoryEntry, type LetterTarget } from "./materials.ts";
import { optionPlan } from "./options.ts";

export type MemoryOrigin = { version: string; answerId: string; convert?: true; equivalent?: true };
export type Mapping =
    | Contact
    | "fact"
    | "ask"
    | "question"
    | "preference"
    | "manual"
    | { answerId: string; confirm?: true; convert?: true; equivalent?: true; version?: string };
export type Remember = Contact | "shared" | "company" | "job";
export function contactMapping(mapping?: Mapping) {
    return typeof mapping === "string" && Object.hasOwn(contacts, mapping) ? (mapping as Contact) : undefined;
}
export type HistoryKind = HistoryEntry["kind"];
export type AddRow = { id: string; section: HistoryKind; count: number };
export const columns = [
    "organization",
    "title",
    "area",
    "score",
    "role",
    "url",
    "location",
    "description",
    "start date",
    "start month",
    "start year",
    "end date",
    "end month",
    "end year",
    "current position",
] as const;
// Only route public questions in these families. No profile values or
// self-identification labels are needed to interpret the job description.
export function contextKind(field: Field) {
    if (field.section || field.siteOnly || field.kind === "file") {
        return;
    }
    if (questionnaireField(field)) {
        return "questionnaire";
    }
    const text = field.label;
    if (
        /\b(?:except|unless|without|not|never|citizen|permanent|only|agree|consent|attest|certify|confirm|signature|decline|passport|clearance|criminal|gender|race|disability|veteran)\b|if (?:yes|no)/i.test(
            text,
        )
    ) {
        return;
    }
    if (/spons[eo]r/i.test(text) && /visa|immigration|employment|work|permit/i.test(text)) {
        return "sponsor";
    }
    if (/authori[sz]ed to work|right to work|legally eligible to work/i.test(text)) {
        return "authorized";
    }
    if (/\bctc\b|cost to company|base (?:salary|pay)/i.test(text)) {
        return "pay";
    }
    if (/currently employed by|previously worked at|ever worked for|current .+ agency/i.test(text)) {
        return "employment";
    }
    if (/\btravel\b/i.test(text) && /willing|able|comfortable/i.test(text)) {
        return "travel";
    }
    // Route both spoken and numeric schedules to the same review. Only
    // explicit profile rules need a locally verifiable numeric limit.
    if (/\b(?:office|on.site)\b/i.test(text) && /\bdays?\b/i.test(text)) {
        return "office";
    }

    return undefined;
}

export type ContextDecision = {
    job: string;
    country?: string | undefined;
    kind: NonNullable<ReturnType<typeof contextKind>>;
    approved: boolean;
    fact?: QuestionnaireFact | undefined;
    rechecked?: boolean;
};

export interface FieldDecision {
    retention?: NonNullable<Field["retention"]>;
    meaning?: FactMeaning;
    context?: ContextDecision | undefined;
    choices?: string[];
    ordinary?: true;
    confidence: number;
    scope?: "shared" | "company" | "job" | "dependent" | undefined;
    lifetime?: Lifetime | undefined;
    column?: (typeof columns)[number] | undefined;
    cached?: boolean;
    reuse?: number;
    relation?: "equivalent" | "convertible" | "context_dependent" | "different" | "insufficient_evidence";
    source?:
        | "saved_answer"
        | "profile_detail"
        | "verified_experience"
        | "deterministic_calculation"
        | "sol_generation"
        | "ask_user"
        | "manual_only"
        | undefined;
    sourceConfidence?: number | undefined;
}
export interface Field {
    // Supplied by the desktop from a verified scan, never by form markup.
    ambiguous?: true;
    meaning?: FactMeaning;
    retention?: { scope: "shared" | "company" | "job" | "skip"; lifetime: Lifetime } | undefined;
    prerequisite?: { question: string; affirmative: boolean } | undefined;
    decision?: FieldDecision | undefined;
    custom?: boolean;
    control?: "dropdown" | "combobox" | "autocomplete" | "multi" | "tokens" | "tree" | "date" | "radio" | undefined;
    virtual?: boolean | undefined;
    appendable?: boolean | undefined;
    issue?: string | undefined;
    questionnaire?: boolean;
    purpose?: "resume" | "letter" | "additional" | "other" | "manual";
    accept?: string;
    characterBound?: number;
    pdf?: boolean;
    required?: boolean;
    help?: string | undefined;
    group?: string | undefined;
    siteOnly?: boolean;
    phoneCountry?: boolean;
    hasPortfolio?: boolean;
    source?: string | undefined;
    unverified?: boolean;
    section?: HistoryKind | undefined;
    row?: number | undefined;
    limit?: number | undefined;
    id: string;
    label: string;
    hint?: string;
    kind: string;
    autocomplete: string;
    options: { text: string; value: string }[];
}

const standard = new Map<string, Contact>([
    ["name", "fullName"],
    ["given-name", "firstName"],
    ["family-name", "lastName"],
    ["email", "email"],
    ["tel", "phone"],
    ["address-level2", "city"],
    ["address-level1", "region"],
    ["country", "country"],
    ["country-name", "country"],
    ["postal-code", "postalCode"],
]);
const common = new Map<string, Contact>([
    ["preferred first name", "preferredName"],
    ["preferred name", "preferredName"],
    ["prefix", "prefix"],
    ["address line 1", "street"],
    ["street address", "street"],
    ["country phone code", "phoneCountry"],
    ["phone device type", "phoneType"],
    ["phone extension", "extension"],
    ["current location", "fullLocation"],
    ["where are you located?", "fullLocation"],
    ["where are you currently located?", "fullLocation"],
    ["current country of residence", "country"],
    ["what is your current country of residence?", "country"],
    ["preferred name (if applicable)", "preferredName"],
    ["when can you start a new role?", "startDate"],
    ["linkedin profile url", "linkedIn"],
    ["github profile", "github"],
    ["github profile url", "github"],
    ["location (city)", "fullLocation"],
    ["location", "fullLocation"],
    ["github url", "github"],
    ["github", "github"],
    ["portfolio url", "portfolio"],
    ["online portfolio or website url", "portfolio"],
    ["portfolio", "portfolio"],
    ["other website", "otherWebsite"],
    ["current company", "currentCompany"],
    ["current employer", "currentCompany"],
    ["current job title", "currentJobTitle"],
    ["current or most recent title", "currentJobTitle"],
    ["current or most recent job title", "currentJobTitle"],
    ["current title", "currentJobTitle"],
    ["years of experience", "yearsExperience"],
    ["earliest start date", "startDate"],
    ["job search status", "searchStatus"],
    ["from where do you intend to work?", "workLocation"],
    ["which location are you applying for?", "workLocation"],
    ["preferred work location", "workLocation"],
    ["preferred work arrangement", "workMode"],
    ["are you willing to relocate?", "relocation"],
    ["commute preference", "commute"],
    ["referrer name", "referrer"],
    ["application source", "source"],
    ["given name", "firstName"],
    ["family name", "lastName"],
    ["surname", "lastName"],
    ["mobile phone", "phone"],
    ["state / province", "region"],
    ["state or province", "region"],
    ["state/province", "region"],
    ["province", "region"],
    ["linkedin profile", "linkedIn"],
    ["first name", "firstName"],
    ["last name", "lastName"],
    ["full name", "fullName"],
    ["legal name", "fullName"],
    ["full legal name", "fullName"],
    ["your name", "fullName"],
    ["email", "email"],
    ["email address", "email"],
    ["phone", "phone"],
    ["phone number", "phone"],
    ["city", "city"],
    ["state", "region"],
    ["country", "country"],
    ["postal code", "postalCode"],
    ["zip code", "postalCode"],
    ["linkedin", "linkedIn"],
    ["linkedin url", "linkedIn"],
    ["website", "website"],
]);

// Manual fields stay out of memory. Review fields require an applicant
// answer, never generated content. Also serialized into the page world.
export function privacy(
    field: Pick<Field, "label" | "hint" | "help" | "group" | "siteOnly" | "meaning"> & { kind?: string },
) {
    if (field.siteOnly) {
        return "manual";
    }
    const text = [field.label, field.hint, field.group, field.help].join(" ").toLowerCase().replace(/[_-]/g, " ");
    if (
        /talent pool|talent community|job alerts|hispanic|latino|gender|sex|race|racial|ethnic|veteran|disabil|religio|pronoun|identity|\bage\b|birth|medical|health|accommodation|criminal|convict|equal opportunity|consent|certif|agree|attest|acknowledge|declar|signature|i confirm|i understand|under penalty|self.identif|voluntary|accep(t|tance).*terms|terms of|privacy|disclosure|diversity|passw|login|verification|security question|access code|one time code|api key|secret key|\botp\b|验证码|ssn|social security|passport|visa (number|id)|permit (number|id)|national id|bank|credit card|tax id|citizen|nationality|clearance|性别|签证号码|残疾|种族|身份|年龄|工资卡|密码|籍贯|民族|声明|签名|同意/.test(
            text,
        )
    ) {
        return "manual";
    }
    if (
        /currently employed by|current .+ agency|ever worked for|previously (worked|employed)|\bvisas?\b|spons[eo]r|work permit|authori[sz].*work|work authori[sz]|eligib.*work|right to work|legally.*work|compensation|salary|\bctc\b|cost to company|wage|\bpay\b|income|薪资|薪酬|签证|工资|赞助|工作许可/.test(
            text,
        )
    ) {
        return "review";
    }
    if (
        /permit|authori[sz]|eligib|legally|permanent residen[tc]|residency status|work status|work in (the|this)(?! office\b)|immigra|授权/.test(
            text,
        )
    ) {
        return "manual";
    }
    if (
        field.meaning?.purpose === "applicant" ||
        (/\b(?:(?<!microsoft )office|on site|hybrid|travel)\b/i.test(text) &&
            (field.kind === "select" || /\bdays?\b|%/i.test(field.label)))
    ) {
        return "review";
    }

    return undefined;
}

export function jobPreference(contact?: Contact) {
    return (
        contact === "workLocation" ||
        contact === "commute" ||
        contact === "relocation" ||
        contact === "workMode" ||
        contact === "source" ||
        contact === "referrer" ||
        contact === "startDate"
    );
}

export function documentCandidate(field: Field) {
    if (
        field.limit === 0 ||
        field.unverified ||
        field.appendable ||
        field.section ||
        field.ambiguous ||
        !field.label.trim()
    ) {
        return false;
    }
    return (
        (field.kind === "textarea" && !privacy(field)) ||
        (field.kind === "file" && !!field.pdf && !privacy({ ...field, siteOnly: false }))
    );
}
export function letterField(field: Field) {
    return field.purpose === "letter" && documentCandidate(field);
}
export function documentTarget(field: Field): LetterTarget {
    return {
        kind: field.kind === "file" ? ("file" as const) : ("textarea" as const),
        label: field.label,
        help: [field.group, field.hint, field.help].filter(Boolean).join("\n"),
        limit: Math.min(field.limit ?? documentBudget, field.characterBound ?? documentBudget, documentBudget),
        ...(field.limit !== undefined && { nativeLimit: field.limit }),
        ...(field.accept !== undefined && { accept: field.accept }),
    };
}

export type DocumentDecision = { purpose: NonNullable<Field["purpose"]>; characters: number };
export function documentSlot(fields: Field[], kind: "letter" | "resume") {
    const slots = fields.filter(
        (f) => f.purpose === kind && documentCandidate(f) && (kind === "letter" || f.kind === "file"),
    );
    return slots.length === 1 ? slots[0] : undefined;
}

export function localMapping(field: Field): Contact | "manual" | undefined {
    const label = field.label
        .toLowerCase()
        .replace(/[＊*✱]/g, "")
        .replace(/\s*(?:\(optional\)|[:：])\s*$/, "")
        .trim();
    if (privacy(field)) {
        return "manual";
    }
    if (field.section || field.kind === "textarea") {
        return undefined;
    }
    if (label === "name" && /^(name|_systemfield_name) /i.test(field.hint ?? "")) {
        return "fullName";
    }
    // The profile has one street line. Never repeat it into an apartment
    // or suite field when a board displays both lines.
    if (label === "address line 2") {
        return "manual";
    }
    if (field.phoneCountry) {
        return "phoneCountry";
    }
    if (/^how did you (hear|learn|find out) about .{1,100}\?$/.test(label)) {
        return "source";
    }
    return common.get(label) ?? standard.get(field.autocomplete);
}

// The classification gate and the row resolver must agree on the column.
export function historyColumn(field: Field): FieldDecision["column"] {
    const { section } = field;
    if (!section) {
        return;
    }
    const name = field.label
        .toLowerCase()
        .replace(/[＊*✱#:]/g, "")
        .replace(/\s+\d+$/, "")
        .replace(/\s+/g, " ")
        .trim();
    if (section === "work" && /^(i )?(currently work here|current position)$/.test(name)) {
        return "current position";
    }
    if (/^(company( name)?|employer( name)?|organization( name)?|公司名称)$/.test(name)) {
        return "organization";
    }
    if (section === "education") {
        if (/^(school( or university)?|university|institution)( name)?$/.test(name)) {
            return "organization";
        }
        if (/^(degree|qualification)$/.test(name)) {
            return "title";
        }
        if (/^(major|field of study|area of study)$/.test(name)) {
            return "area";
        }
        if (/^(gpa|grade|overall result \(gpa\))$/.test(name)) {
            return "score";
        }
    }
    if (section === "project") {
        if (/^(project )?(name|title)$/.test(name)) {
            return "title";
        }
        if (/^(project )?(url|link|website)$/.test(name)) {
            return "url";
        }
    }
    if (/^(job title|position( title)?|title|role|职位)$/.test(name)) {
        return section === "project" ? "role" : "title";
    }
    if (/^(location|city, state)$/.test(name)) {
        return "location";
    }
    if (/^((job|role|project|work) )?(description|responsibilities|summary|duties|工作描述)$/.test(name)) {
        return "description";
    }
    const date = /^(from|to|start|end|graduation)(?: (date|month|year))?$/.exec(name);
    if (date) {
        const side = date[1] === "from" || date[1] === "start" ? "start" : "end";
        return columns.find((c) => c === side + " " + (date[2] ?? "date"));
    }
    return undefined;
}

// Exact identity controls and explicit browser tokens can be filled immediately.
// The wider alias table is only a fallback without an online classification.
export function direct(field: Field, local?: Contact | "manual") {
    return (
        !!local &&
        (local === "manual" ||
            field.phoneCountry ||
            (local === "street" &&
                field.kind === "text" &&
                !field.help &&
                !field.group &&
                /^address line 1$/i.test(field.label)) ||
            standard.get(field.autocomplete) === local ||
            (local === "currentJobTitle" &&
                !field.help &&
                !field.group &&
                /^current or most recent /i.test(field.label)) ||
            (!jobPreference(local) && field.label.trim().toLowerCase() === contacts[local].toLowerCase()) ||
            [
                "firstName",
                "lastName",
                "fullName",
                "email",
                "phone",
                "city",
                "region",
                "country",
                "postalCode",
                "linkedIn",
                "github",
                "portfolio",
                "preferredName",
                "fullLocation",
                "workLocation",
                "source",
            ].includes(local))
    );
}

export function questionnaireField(field: Field) {
    return field.questionnaire && !field.decision?.ordinary;
}

// Only empty, ordinary list buttons can be opened to preview their choices.
// The desktop still checks the live platform, control and document identity.
export function previewMenu(field: Field) {
    return !!(
        field.required &&
        field.custom &&
        field.control === "dropdown" &&
        !field.unverified &&
        !field.questionnaire &&
        !field.section &&
        !field.appendable &&
        !privacy(field)
    );
}

export function skillMenu(field: Field) {
    return (
        !questionnaireField(field) &&
        field.kind === "select" &&
        !localMapping(field) &&
        /technolog|skill|framework|tool|programming|database|技术|技能|编程/i.test(field.label)
    );
}

// Only public option categories may be resolved by Sol. Compare with
// the applicant's preference locally, after classification.
export const categories = {
    source: ["LinkedIn", "Indeed", "GitHub", "Company website", "Referral"],
    workMode: ["Remote", "Hybrid", "On-site"],
};
export function optionCategory(field: Field, mapping?: Mapping) {
    const key = mapping ?? localMapping(field);
    return field.kind === "select" &&
        field.options.length &&
        field.options.length <= 30 &&
        (key === "source" || key === "workMode")
        ? key
        : undefined;
}

export function placeKey(text: string) {
    const regions =
        "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia"
            .toLowerCase()
            .split("|");
    const codes =
        "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(
            " ",
        );
    return text
        .toLowerCase()
        .replace(/\b(united states( of america)?|u\.?s\.?a?)\b\.?/g, "us")
        .replace(/[()]/g, "")
        .replace(/\s*\+\s*/g, "+")
        .split(",")
        .map((p) => {
            const part = p.trim();
            return codes[regions.indexOf(part)] ?? part;
        })
        .join(",");
}

// An open country or region selector can invalidate all downstream choices.
// Wait for a later scan of that address before considering its dependents.
export function deferredLocationFields(fields: readonly Field[]) {
    const parents = new Map<string, Set<"country" | "region">>();
    const addresses = fields.map((field) => {
        const key = localMapping(field.siteOnly ? { ...field, siteOnly: false } : field);
        const group = field.group ?? "";
        if (field.kind === "select" && !field.appendable && (key === "country" || key === "region")) {
            const selectors = parents.get(group) ?? new Set<"country" | "region">();
            selectors.add(key);
            parents.set(group, selectors);
        }
        return { key, group, id: field.id };
    });
    const deferred = new Set<string>();
    for (const { key, group, id } of addresses) {
        const selectors = parents.get(group);
        if (selectors && (key === "city" || (key === "region" && selectors.has("country")))) {
            deferred.add(id);
        }
    }
    return deferred;
}

export function recoveryTopic(field: Field) {
    if (
        field.kind !== "select" ||
        field.unverified ||
        field.questionnaire ||
        field.appendable ||
        field.virtual ||
        privacy(field) ||
        !["combobox", "autocomplete", "dropdown"].includes(field.control ?? "")
    ) {
        return;
    }
    const label = field.label
        .trim()
        .replace(/[＊*✱:]+$/, "")
        .trim();
    if (/^(?:university|school(?: or university)?|institution)(?: name)?$/i.test(label)) {
        return "school";
    }
    if (/^(?:highest )?(?:degree|qualification)(?: type)?$/i.test(label)) {
        return "degree";
    }
    if (/^(?:current )?(?:company|employer|organization)(?: name)?$/i.test(label)) {
        return "employer";
    }
    if (/^(?:city|(?:current |full )?location(?: \(city\))?)$/i.test(label)) {
        return "location";
    }
    return undefined;
}

export function suggestedValue(field: Field, contact: string) {
    const value = contact.trim();
    if (field.kind === "month" || field.kind === "date" || field.control === "date") {
        if (field.kind === "month" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)) {
            return value;
        }
        const day = new Date(value + "T00:00:00Z");
        if (
            !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) ||
            !Number.isFinite(day.getTime()) ||
            !day.toISOString().startsWith(value)
        ) {
            return "";
        }
        return field.kind === "month" ? value.slice(0, 7) : value;
    }
    if (field.kind !== "select" || !value || (field.custom && !field.options.length)) {
        return value;
    }
    const key = localMapping(field);
    const label = key && key !== "manual" ? contacts[key] : field.label;
    const { matches } = optionPlan(label, value, placeKey);
    const choices = field.options.filter(
        (o) => matches(o.text) || o.value.trim().toLowerCase() === value.toLowerCase(),
    );
    if (choices.length) {
        return choices.length === 1 ? choices[0]!.text : "";
    }
    // Initial recommendations and a window of virtual rows are not exhaustive.
    const partial =
        field.virtual ||
        field.control === "combobox" ||
        field.control === "autocomplete" ||
        field.control === "tokens" ||
        field.control === "tree" ||
        field.control === "multi";
    return field.custom && partial && !privacy(field) && !questionnaireField(field) ? value : "";
}

// A site may rebuild its controls after every change. Only a fresh scan can
// authorize a write, but a replacement alone must not trigger another AI call.
export function fieldKey(field: Field, step?: string) {
    // A single letter can switch between a file and a text editor. A
    // transient mode change never authorizes a second automatic delivery.
    if (field.purpose === "letter") {
        return JSON.stringify([step, "letter"]);
    }
    return JSON.stringify([
        step,
        field.section,
        field.row,
        field.kind,
        field.label,
        field.autocomplete,
        field.group,
        field.prerequisite?.question,
        field.help,
        field.limit,
        field.custom ? [] : field.options.map((o) => o.text),
    ]);
}
