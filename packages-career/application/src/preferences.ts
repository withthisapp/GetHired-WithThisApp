/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Preferences
 */

import type { Details } from "@get-hired/career-profile";
import type { Application } from "./index.ts";
import type { Field } from "./fields.ts";

export { countryName, countryRecord, sponsorship, regionsFor, eligibilityCountry } from "./preferences/countries.ts";
import { key, expired, countryRecord, sponsorship, eligibilityCountry } from "./preferences/countries.ts";

import { arrangementRows, employerRows, employmentColumn, namesEmployer, payRows, payTerms, requirement, supported } from "./preferences/terms.ts";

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

export function employmentCriterion(column: ReturnType<typeof employmentColumn>) {
    return column === "agency" ? "current agency within the named employer group" : column === "current" ?
        "currently employed by the named company or any agency in the named group/network" :
        column === "contractorIncluded" ? "ever worked for the employer as an employee OR a contractor/consultant" : "previous employment at the named employer group";
}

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

export function preference(field: Field, details: Details, job: Application | undefined): { value: string; country?: string; reason: string; issue?: string; skip?: boolean; criterion?: string } | undefined {
    if (!supported(field)) return;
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
        return {
            value: value ?? "", country, reason, criterion: kind === "authorized" ? "current legal authorization to work in " + country :
                "employer visa sponsorship in " + country + (now && later ? " now OR in future" : now ? " now only" : " in future only")
        };
    }
    if (kind === "employment") {
        if (!employer) return;
        const rows = employerRows(details, employer).filter(r =>
            [r.company, ...r.aliases.split(",")].some(name => namesEmployer(text, name)));
        if (rows.length !== 1 || expired(rows[0])) return;
        const row = rows[0];
        const column = employmentColumn(text);
        const agency = column === "agency";
        const value = agency && row.current !== "Yes" ? "" : row[column];
        // An exact, optional follow-up can be left empty without approving
        // any write. Never apply that exception to a required or edited answer.
        const exactAgency = [row.company, ...row.aliases.split(",")].some(name =>
            key(text) === "current " + key(name) + " agency (if applicable)");
        const skip = agency && !field.required && row.current === "No" && exactAgency;
        if (!c.approved && !skip) return;
        const criterion = employmentCriterion(column);
        return { value, reason: "Employment · " + row.company, skip, criterion };
    }
    if (kind === "pay") {
        const terms = payTerms(field, job, country);
        if (!terms) return;
        const rows = payRows(details, terms);
        if (rows.length !== 1 || expired(rows[0])) return;
        const reason = [terms.country, terms.currency, terms.period, terms.kind].join(" · ");
        return { value: rows[0].amount, reason, criterion: reason };
    }
    const rows = arrangementRows(details, job.location ?? "");
    if (rows?.length !== 1 || expired(rows[0])) return;
    const row = rows[0];
    const limit = kind === "office" ? row.days : row.travel;
    const amount = requirement(kind, text, job);
    if (limit === undefined || amount === undefined) return;
    return { value: amount <= limit ? "Yes" : "No", reason: row.location + " · " + kind + " limit " + limit + (kind === "office" ? " days" : "%") };
}
