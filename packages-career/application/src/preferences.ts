/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Preferences
 */

import type { Details } from "@get-hired/career-profile";
import type { Application } from "./materials.ts";
import { contextKind, type Field } from "./fields.ts";

export { countryName, countryRecord, sponsorship, regionsFor, eligibilityCountry } from "./preferences/countries.ts";
import { key, expired, countryRecord, sponsorship, eligibilityCountry } from "./preferences/countries.ts";

import { questionnaireRule } from "./preferences/questionnaire.ts";
import {
    arrangementRows,
    employerRows,
    employmentColumn,
    namesEmployer,
    payRows,
    payTerms,
    requirement,
    supported,
} from "./preferences/terms.ts";

export function employmentCriterion(column: ReturnType<typeof employmentColumn>) {
    if (column === "agency") {
        return "current agency within the named employer group";
    }
    if (column === "current") {
        return "currently employed by the named company or any agency in the named group/network";
    }
    if (column === "contractorIncluded") {
        return "ever worked for the employer as an employee OR a contractor/consultant";
    }
    return "previous employment at the named employer group";
}

function disclosure(field: Field, details: Details) {
    const keys: Record<string, keyof NonNullable<Details["disclosures"]>> = {
        gender: "gender",
        "gender identity": "gender",
        "what gender identity do you most closely identify with?": "gender",
        race: "race",
        "veteran status": "veteran",
        "are you hispanic/latino?": "hispanic",
        pronouns: "pronouns",
    };
    const label = key(field.label);
    if (!Object.hasOwn(keys, label) || !["select", "text"].includes(field.kind)) {
        return;
    }
    const value = details.disclosures?.[keys[label]!];
    if (value) {
        return { value, reason: "Voluntary disclosure you enabled" };
    }

    return undefined;
}

export function preference(
    field: Field,
    details: Details,
    job: Application | undefined,
):
    | {
          value: string;
          country?: string;
          promptOnly?: true;
          reason: string;
          issue?: string | undefined;
          skip?: boolean;
          criterion?: string;
      }
    | undefined {
    if (!supported(field)) {
        return;
    }
    const personal = disclosure(field, details);
    if (personal) {
        return personal;
    }
    const c = field.decision?.context;
    const kind = contextKind(field);
    if (
        !job ||
        !kind ||
        !c ||
        c.job !== job.id ||
        c.kind !== kind ||
        (!c.approved && kind !== "employment" && kind !== "questionnaire")
    ) {
        return;
    }
    if (kind === "questionnaire") {
        const target = questionnaireRule(field, job, details);
        if (target?.row && !expired(target.row)) {
            return { value: target.row.answer, reason: target.scope };
        }
        return;
    }
    const text = field.label;
    const country = c.country;
    const employer = key(job.employer);
    if (kind === "sponsor" || kind === "authorized") {
        if (!country || !eligibilityCountry(field, job.location ?? "", country)) {
            return;
        }
        const { row, issue } = countryRecord(details, country, employer);
        const reason = country + " · Work authorization";
        if (!row || issue || !row.auto) {
            return { country, reason, issue, value: "", ...(!row && !issue && { promptOnly: true as const }) };
        }
        const now = /\b(now|currently|today|presently)\b/i.test(text);
        const later = /future|later|eventually/i.test(text);
        let value;
        if (kind === "authorized") {
            value = row.authorized;
        } else if (now && later) {
            value = sponsorship(row).value;
        } else if (now) {
            value = row.sponsorshipNow;
        } else if (later) {
            value = row.sponsorshipLater;
        } else {
            value = "";
        }
        const getRequirementTime = () => {
            if (now && later) {
                return " now OR in future";
            }
            if (now) {
                return " now only";
            }
            return " in future only";
        };
        return {
            value: value ?? "",
            country,
            reason,
            criterion:
                kind === "authorized"
                    ? "current legal authorization to work in " + country
                    : "employer visa sponsorship in " + country + getRequirementTime(),
        };
    }
    if (kind === "employment") {
        if (!employer) {
            return;
        }
        const rows = employerRows(details, employer).filter((r) =>
            [r.company, ...r.aliases.split(",")].some((name) => namesEmployer(text, name)),
        );
        if (rows.length !== 1 || !rows[0] || expired(rows[0])) {
            return;
        }
        const row = rows[0];
        const column = employmentColumn(text);
        const agency = column === "agency";
        const value = agency && row.current !== "Yes" ? "" : row[column];
        // An exact, optional follow-up can be left empty without approving
        // any write. Never apply that exception to a required or edited answer.
        const exactAgency = [row.company, ...row.aliases.split(",")].some(
            (name) => key(text) === "current " + key(name) + " agency (if applicable)",
        );
        const skip = agency && !field.required && row.current === "No" && exactAgency;
        if (!c.approved && !skip) {
            return;
        }
        const criterion = employmentCriterion(column);
        return { value, reason: "Employment · " + row.company, skip, criterion };
    }
    if (kind === "pay") {
        const terms = payTerms(field, job, country);
        if (!terms) {
            return;
        }
        const rows = payRows(details, terms);
        if (rows.length !== 1 || !rows[0] || expired(rows[0])) {
            return;
        }
        const reason = [terms.country, terms.currency, terms.period, terms.kind].join(" · ");
        return { value: rows[0].amount, reason, criterion: reason };
    }
    const rows = arrangementRows(details, job.location ?? "");
    if (rows.length !== 1 || !rows[0] || expired(rows[0])) {
        return;
    }
    const row = rows[0];
    const limit = kind === "office" ? row.days : row.travel;
    const amount = requirement(kind, text, job);
    if (limit === undefined || amount === undefined) {
        return;
    }
    return {
        value: amount <= limit ? "Yes" : "No",
        reason: row.location + " · " + kind + " limit " + limit + (kind === "office" ? " days" : "%"),
    };
}
