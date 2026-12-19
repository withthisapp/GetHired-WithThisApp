/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Fields
 */

import { applicationFields as contacts, type ApplicationKey as Contact } from "@get-hired/career-profile";
import type { Lifetime } from "@get-hired/career-profile/answers";
import type { QuestionnaireFact } from "@get-hired/career-profile";
import type { HistoryEntry } from "./materials.ts";

export type Mapping =
    | Contact
    | "fact"
    | "companyPreference"
    | "jobPreference"
    | "temporaryPreference"
    | "ask"
    | "question"
    | "preference"
    | "manual"
    | { answerId: string; confirm?: true; convert?: true };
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
    if (/\d days?.*(?:office|on.site)|(?:office|on.site).*\d days?/i.test(text)) {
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
    decision?: FieldDecision | undefined;
    custom?: boolean;
    questionnaire?: boolean;
    letter?: boolean;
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
    ["phone extension", "extension"],
    ["current location", "fullLocation"],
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
    ["portfolio", "portfolio"],
    ["other website", "otherWebsite"],
    ["current company", "currentCompany"],
    ["current employer", "currentCompany"],
    ["current job title", "currentJobTitle"],
    ["current title", "currentJobTitle"],
    ["years of experience", "yearsExperience"],
    ["earliest start date", "startDate"],
    ["job search status", "searchStatus"],
    ["from where do you intend to work?", "workLocation"],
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
    ["linkedin profile", "linkedIn"],
    ["first name", "firstName"],
    ["last name", "lastName"],
    ["full name", "fullName"],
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

// Ordinary matching, learning and drafting exclude protected fields.
// Explicit profile rules are checked separately at write time.
// Also serialized into the isolated page world to exclude protected edits
// from site learning. Keep this check self-contained.
export function privacy(field: Pick<Field, "label" | "hint" | "help" | "group" | "siteOnly">) {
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
        /currently employed by|current .+ agency|ever worked for|previously (worked|employed)|visa|spons[eo]r|work permit|authori[sz].*work|work authori[sz]|eligib.*work|right to work|legally.*work|compensation|salary|\bctc\b|cost to company|wage|\bpay\b|income|薪资|薪酬|签证|工资|赞助|工作许可/.test(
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
        (/\btravel\b/i.test(field.label) && /\d\s*%/.test(field.label)) ||
        (/office|on.site/i.test(field.label) && /\d days?\b/i.test(field.label))
    ) {
        return "review";
    }

    return undefined;
}

export function jobQuestion(label: string) {
    return /ever worked|previously (worked|employed)|\breferr|how did you hear|why\b|this (job|position|role|company|opportunity)|our (company|team)|join us|cover letter|为什么|本公司|本岗位/i.test(
        label,
    );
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

export function localMapping(field: Field): Contact | "manual" | undefined {
    const label = field.label
        .toLowerCase()
        .replace(/[＊*✱]/g, "")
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
    if (field.phoneCountry) {
        return "phoneCountry";
    }
    if (/^how did you (hear|learn|find out) about .{1,100}\?$/.test(label)) {
        return "source";
    }
    return common.get(label) ?? standard.get(field.autocomplete);
}

// Exact identity controls and explicit browser tokens can be filled immediately.
// The wider alias table is only a fallback without an online classification.
export function direct(field: Field, local?: Contact | "manual") {
    return (
        !!local &&
        (local === "manual" ||
            field.phoneCountry ||
            standard.get(field.autocomplete) === local ||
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

export function skillMenu(field: Field) {
    return (
        !questionnaireField(field) &&
        field.kind === "select" &&
        !localMapping(field) &&
        /technolog|skill|framework|tool|programming|database|技术|技能|编程/i.test(field.label)
    );
}

// Only public option categories may be resolved by Luna. Compare with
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

export function suggestedValue(field: Field, contact: string) {
    const value = contact.trim();
    if (field.kind !== "select" || !value || (field.custom && !field.options.length)) {
        return value;
    }
    const exact = field.options.filter((o) =>
        [o.text, o.value].some((v) => v.trim().toLowerCase() === value.toLowerCase()),
    );
    if (exact.length) {
        return exact.length === 1 ? exact[0]!.text : "";
    }
    const key = localMapping(field);
    if (key !== "country" && key !== "region" && key !== "phoneCountry") {
        return "";
    }
    const aliases = field.options.filter((o) => placeKey(o.text) === placeKey(value));
    return aliases.length === 1 ? aliases[0]!.text : "";
}
