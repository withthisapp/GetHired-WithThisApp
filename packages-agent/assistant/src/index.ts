/**
 * @author GetHired Contributers
 * @package Agent Assistant
 * @namespace Root
 * @description Index
 */

export const contacts = {
    fullName: "Full name", firstName: "First name", lastName: "Last name",
    email: "Email", phone: "Phone", city: "City", region: "State or province",
    country: "Country", postalCode: "Postal code", linkedIn: "LinkedIn", website: "Website",
};
export type Contact = keyof typeof contacts;
export type Mapping = Contact | "question" | "manual";
export interface Field {
    id: string;
    label: string;
    hint?: string;
    kind: string;
    autocomplete: string;
    options: { text: string; value: string }[];
}
export interface Source { id: string; title: string; organization: string; start: string; end: string; statement: string }
export interface Requirement { text: string; required: boolean; sources: Source[]; question: string }
export interface Report { title: string; requirements: Requirement[]; bullets: Source[] }
export type Request =
    | { action: "scan" | "job" }
    | { action: "match"; ids: string[] }
    | { action: "analyze"; text: string }
    | { action: "draft" | "option"; id: string }
    | { action: "fill"; id: string; value: string };
export type Result =
    | { kind: "fields"; fields: Field[] }
    | { kind: "job"; text: string }
    | { kind: "matches"; matches: Record<string, Mapping> }
    | { kind: "report"; report: Report }
    | { kind: "answer"; text: string; sources: Source[] }
    | { kind: "option"; value: string }
    | { kind: "filled" }
    | { kind: "error"; message: string };
export interface AssistantAPI { run(request: Request): Promise<Result>; cancel(): void }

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

// These questions require the applicant's own answer, even when a model could guess.
export function localMapping(field: Field): Mapping | undefined {
    const label = field.label.toLowerCase().replace(/\*/g, "").trim();
    if (/visa|sponsor|permit|authori[sz]|eligib|right to work|legally|permanent residen[tc]|residency status|work status|work in (the|this)|immigra|citizen|nationality|clearance|compensation|salary|wage|pay\b|income|gender|sex|race|racial|ethnic|veteran|disabil|religio|pronoun|identity|\bage\b|birth|medical|health|accommodation|criminal|convict|equal opportunity|consent|certif|agree|diversity|passw|login|verification|ssn|social security|passport|bank|credit card|tax id|薪资|薪酬|性别|签证|授权|国籍|残疾|种族|身份|年龄|工资|赞助|密码|籍贯|民族|工作许可/.test(label + " " + (field.hint ?? "").toLowerCase())) return "manual";
    if (field.kind === "textarea") return undefined;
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
