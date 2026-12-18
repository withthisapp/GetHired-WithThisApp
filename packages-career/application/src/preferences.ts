/**
 * @author GetHired Contributers
 * @package Career Application
 * @namespace Root
 * @description Preferences
 */

import type { Details, Eligibility } from "@get-hired/career-profile";
import type { Application } from "./index.ts";
import type { Field } from "./fields.ts";

const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
export function countryName(input: string) {
    const text = input.trim().replace(/\./g, "");
    if (/^(usa?|united states( of america)?)$/i.test(text)) return "United States";
    if (/^uk$/i.test(text)) return "United Kingdom";
    return /^[a-z]{2}$/i.test(text) ? names.of(text.toUpperCase()) ?? text : text;
}
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const same = (a: string, b: string) => key(countryName(a)) === key(countryName(b));
const expired = (row: { until?: string }) => !!row.until && Date.now() > new Date(row.until + "T23:59:59.999").getTime();
// Always include explicit country names in a posting. For city-only
// locations provide a bounded set of common markets for Luna to resolve.
const markets = "US CA GB IN IL AU DE FR ES IE NL JP SG IT NZ CH SE PL BR MX CN HK TW KR AE ZA AT DK FI NO PT PH ID BE AR TR VN PK NG TH MY CZ UA".split(" ").map(countryName);
const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const namesList = letters.flatMap(a => letters.map(b => names.of(a + b))).filter((name): name is string => !!name);
export function regionsFor(text: string) {
    const source = " " + key(text).replace(/[^\p{L}]+/gu, " ") + " ";
    return [...new Set([...markets, ...namesList.filter(name => source.includes(" " + key(name) + " ")).slice(0, 10)])];
}

// Resolve eligibility per question. A country named in one field must
// never supply the jurisdiction of a different field.
function namedCountries(text: string) {
    const source = " " + key(text.replace(/\b(?:U\.?S\.?(?:A\.?)?|USA)\b/g, "United States")
        .replace(/\bU\.?K\b/g, "United Kingdom")).replace(/[^\p{L}]+/gu, " ") + " ";
    return [...new Set(namesList.filter(name => !["Georgia", "Jersey"].includes(name) &&
        source.includes(" " + key(name) + " ")))];
}

export function eligibilityCountry(field: Field, location: string, inferred?: string) {
    const named = namedCountries([field.label, field.help, field.group].join(" "));
    if (!named.length) return inferred;
    if (named.length !== 1 || inferred && !same(inferred, named[0]) ||
        namedCountries(location).some(name => !same(name, named[0]))) return;
    return named[0];
}

export function sponsorship(row: Eligibility) {
    const { sponsorshipNow: now, sponsorshipLater: later, sponsorship: combined } = row;
    const calculated = now === "Yes" || later === "Yes" ? "Yes" : now === "No" && later === "No" ? "No" : "";
    return { value: calculated || combined, conflict: !!(combined && calculated && combined !== calculated) };
}

export function countryRecord(details: Details, country: string, employer: string) {
    const matches = details.eligibility?.filter(r => same(r.country, country)) ?? [];
    const specific = matches.filter(r => r.employer && key(r.employer) === key(employer));
    const rows = specific.length ? specific : matches.filter(r => !r.employer);
    const row = rows[0];
    const issue = rows.length > 1 || row && sponsorship(row).conflict ? "Conflicting answers" :
        row && expired(row) ? "Expired" : undefined;
    return { row, issue };
}

// Only route public questions in these families. No profile values or
// self-identification labels are needed to interpret the job description.
export function contextKind(field: Field) {
    if (field.section || field.siteOnly || field.kind === "file") return;
    const text = field.label;
    if (/\b(?:except|unless|without|not|never|citizen|permanent|only|agree|consent|attest|certify|confirm|signature|decline|passport|clearance|criminal|gender|race|disability|veteran)\b|if (?:yes|no)/i.test(text)) return;
    if (/spons[eo]r/i.test(text) && /visa|immigration|employment|work|permit/i.test(text)) return "sponsor";
    if (/authori[sz]ed to work|right to work|legally eligible to work/i.test(text)) return "authorized";
    if (/\bctc\b|cost to company|base (?:salary|pay)/i.test(text)) return "pay";
    if (/currently employed by|previously worked at|ever worked for|current .+ agency/i.test(text)) return "employment";
    if (/\btravel\b/i.test(text) && /willing|able|comfortable/i.test(text)) return "travel";
    if (/\d days?.*(?:office|on.site)|(?:office|on.site).*\d days?/i.test(text)) return "office";
}

export type ContextDecision = {
    job: string;
    country?: string;
    kind: NonNullable<ReturnType<typeof contextKind>>;
    approved: boolean;
    rechecked?: boolean;
};

function disclosure(field: Field, details: Details) {
    const keys: Record<string, keyof NonNullable<Details["disclosures"]>> = {
        gender: "gender", "gender identity": "gender", "what gender identity do you most closely identify with?": "gender",
        race: "race", "veteran status": "veteran", "are you hispanic/latino?": "hispanic", pronouns: "pronouns",
    };
    const label = key(field.label);
    if (!Object.hasOwn(keys, label) || !["select", "text"].includes(field.kind)) return;
    const value = details.disclosures?.[keys[label]];
    if (value) return { value, reason: "Voluntary disclosure you enabled" };
}

export function preference(field: Field, details: Details, job: Application | undefined):
    { value: string; country?: string; reason: string; issue?: string; skip?: boolean; criterion?: string } | undefined {
    if (field.siteOnly || field.unverified || field.section || field.kind === "checkbox" ||
        /agree|consent|attest|certif|acknowledge|signature|passport|citizenship|authorized representative/i.test([field.label, field.group, field.help].join(" "))) return;
    const personal = disclosure(field, details);
    if (personal) return personal;
    const c = field.decision?.context;
    const kind = contextKind(field);
    if (!job || !kind || !c || c.job !== job.id || c.kind !== kind || !c.approved && kind !== "employment") return;
    const text = field.label;
    const country = c.country;
    const employer = key(job.employer);
    if (kind === "sponsor" || kind === "authorized") {
        if (!country || !eligibilityCountry(field, job.location ?? "", country)) return;
        const { row, issue } = countryRecord(details, country, employer);
        const reason = country + " · Work authorization";
        if (!row || issue || !row.auto) return { country, reason, issue, value: "" };
        const now = /\b(now|currently|today|presently)\b/i.test(text);
        const later = /future|later|eventually/i.test(text);
        const value = kind === "authorized" ? row.authorized : now && later ? sponsorship(row).value :
            now ? row.sponsorshipNow : later ? row.sponsorshipLater : "";
        return { value: value ?? "", country, reason, criterion: kind === "authorized" ? "current legal authorization to work in " + country :
            "employer visa sponsorship in " + country + (now && later ? " now OR in future" : now ? " now only" : " in future only") };
    }
    if (kind === "employment") {
        if (!employer) return;
        const rows = details.employment?.filter(r => {
            const labels = [r.company, ...r.aliases.split(",")].map(key).filter(Boolean);
            return labels.includes(employer) && labels.some(label => (" " + key(text).replace(/[?,]/g, " ") + " ").includes(" " + label + " "));
        });
        if (rows?.length !== 1 || expired(rows[0])) return;
        const row = rows[0];
        const agency = /current .+ agency/i.test(text);
        const current = /currently employed/i.test(text);
        const inclusive = /contractor|consultant/i.test(text);
        const value = agency ? row.current === "Yes" ? row.agency : "" :
            current ? row.current : inclusive ? row.contractorIncluded : row.previous;
        // An exact, optional follow-up can be left empty without approving
        // any write. Never apply that exception to a required or edited answer.
        const exactAgency = [row.company, ...row.aliases.split(",")].some(name =>
            key(text) === "current " + key(name) + " agency (if applicable)");
        const skip = agency && !field.required && row.current === "No" && exactAgency;
        if (!c.approved && !skip) return;
        const criterion = agency ? "current agency within the named employer group" : current ?
            "currently employed by the named company or any agency in the named group/network" :
            inclusive ? "ever worked for the employer as an employee OR a contractor/consultant" : "previous employment at the named employer group";
        return { value, reason: "Employment · " + row.company, skip, criterion };
    }
    if (kind === "pay") {
        if (!country || /range|lakh|lpa|thousand|bonus|equity|stock|minimum|maximum/i.test(text)) return;
        const current = /\b(current|present)\b/i.test(text);
        const expected = /\b(expected|desired|target)\b/i.test(text);
        if (current === expected) return;
        const ctc = /ctc|cost to company/i.test(text);
        const pay = (current ? "current " : "expected ") + (ctc ? "CTC" : "base");
        const period = /month/i.test(text) ? "monthly" : /hour/i.test(text) ? "hourly" : /annual|year/i.test(text) || ctc ? "annual" : "";
        const currencies = text.match(/\b[A-Z]{3}\b/g)?.filter(s => Intl.supportedValuesOf("currency").includes(s)) ?? [];
        const currency = currencies.length === 1 ? currencies[0] : !currencies.length && !/[$€£]|currency other/i.test(text) ?
            ({ "United States": "USD", India: "INR", Canada: "CAD", "United Kingdom": "GBP", Israel: "ILS" } as Record<string, string>)[country] : "";
        const rows = details.compensation?.filter(r => r.kind === pay && r.period === period && r.currency === currency &&
            same(r.country, country) && (current || key(r.role) === key(job.report.title)));
        if (rows?.length !== 1 || expired(rows[0])) return;
        const reason = [country, currency, period, pay].join(" · ");
        return { value: rows[0].amount, reason, criterion: reason };
    }
    const rows = details.arrangements?.filter(r => key(r.location) === key(job.location ?? ""));
    if (rows?.length !== 1 || expired(rows[0])) return;
    const row = rows[0];
    const limit = kind === "office" ? row.days : row.travel;
    const requirements = kind === "office" ? [...text.matchAll(/\b([1-7]) days?\b/gi)] :
        [...(/%/.test(text) ? text : job.description).matchAll(/(?:travel[^.%\n]{0,45}?(\d{1,3})\s*%|(\d{1,3})\s*%[^.%\n]{0,24}?travel)/gi)];
    if (limit === undefined || requirements.length !== 1) return;
    const amount = Number(requirements[0][1] ?? requirements[0][2]);
    return { value: amount <= limit ? "Yes" : "No", reason: row.location + " · " + kind + " limit " + limit + (kind === "office" ? " days" : "%") };
}
