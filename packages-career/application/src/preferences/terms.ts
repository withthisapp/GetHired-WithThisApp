/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Preferences
 * @description Terms
 */

import type { Details, payKinds } from "@get-hired/career-profile";
import type { Application } from "../materials.ts";
import type { Field } from "../fields.ts";
import { key, same } from "./countries.ts";

export function supported(field: Field) {
    if (
        field.siteOnly ||
        field.unverified ||
        field.section ||
        field.kind === "checkbox" ||
        /agree|consent|attest|certif|acknowledge|signature|passport|citizenship|authorized representative/i.test(
            [field.label, field.group, field.help].join(" "),
        )
    ) {
        return false;
    }
    return true;
}

export function payTerms(field: Field, job: Application, country?: string) {
    const text = field.label;
    if (
        !country ||
        /range|lakh|lpa|thousand|bonus|equity|stock|minimum|maximum/i.test([text, field.help, field.group].join(" "))
    ) {
        return;
    }
    const current = /\b(current|present)\b/i.test(text);
    const expected = /\b(expected|desired|target)\b/i.test(text);
    if (current === expected) {
        return;
    }
    const ctc = /ctc|cost to company/i.test(text);
    let pay: (typeof payKinds)[number];
    if (current) {
        pay = ctc ? "current CTC" : "current base";
    } else {
        pay = ctc ? "expected CTC" : "expected base";
    }
    const periods = [/month/i, /hour/i, /annual|year/i].map((re) => re.test(text));
    if (periods.filter(Boolean).length > 1) {
        return;
    }
    let period: "annual" | "monthly" | "hourly" | "";
    if (periods[0]) {
        period = "monthly";
    } else if (periods[1]) {
        period = "hourly";
    } else if (periods[2] || ctc) {
        period = "annual";
    } else {
        period = "";
    }
    const currencies = text.match(/\b[A-Z]{3}\b/g)?.filter((s) => Intl.supportedValuesOf("currency").includes(s)) ?? [];
    let currency;
    if (currencies.length === 1) {
        currency = currencies[0];
    } else if (!currencies.length && !/[$€£]|currency other/i.test(text)) {
        currency = (
            { "United States": "USD", India: "INR", Canada: "CAD", "United Kingdom": "GBP", Israel: "ILS" } as Record<
                string,
                string
            >
        )[country];
    } else {
        currency = "";
    }
    const role = expected ? job.report.title.trim() : "";
    if (!period || !currency || (expected && !role)) {
        return;
    }
    return { country, currency, period, kind: pay, role };
}

export function payRows(details: Details, terms: NonNullable<ReturnType<typeof payTerms>>) {
    return (
        details.compensation?.filter(
            (r) =>
                r.kind === terms.kind &&
                r.period === terms.period &&
                r.currency === terms.currency &&
                same(r.country, terms.country) &&
                (!terms.role || key(r.role) === key(terms.role)),
        ) ?? []
    );
}

export function employmentColumn(text: string) {
    const agency = /current .+ agency/i.test(text);
    const current = /currently employed/i.test(text);
    const inclusive = /contractor|consultant/i.test(text);
    if (agency) {
        return "agency";
    }
    if (current) {
        return "current";
    }
    if (inclusive) {
        return "contractorIncluded";
    }
    return "previous";
}

export function employerRows(details: Details, employer: string) {
    return (
        details.employment?.filter((r) =>
            [r.company, ...r.aliases.split(",")].map(key).filter(Boolean).includes(key(employer)),
        ) ?? []
    );
}

export function namesEmployer(text: string, company: string) {
    return !!key(company) && (" " + key(text).replace(/[?,]/g, " ") + " ").includes(" " + key(company) + " ");
}

export function arrangementRows(details: Details, location: string) {
    return details.arrangements?.filter((r) => key(r.location) === key(location)) ?? [];
}

export function requirement(kind: "office" | "travel", text: string, job: Application) {
    const source = kind === "travel" && !text.includes("%") ? job.description : text;
    if (/\d\s*(?:[-–—/]|to|or|and)\s*\d+\s*(?:%|days?\b)|\d\.\d+\s*(?:%|days?\b)/i.test(source)) {
        return;
    }
    const requirements =
        kind === "office"
            ? [...text.matchAll(/\b([1-7]) days?\b/gi)]
            : [...source.matchAll(/(?:travel[^.%\n]{0,45}?(\d{1,3})\s*%|(\d{1,3})\s*%[^.%\n]{0,24}?travel)/gi)];
    if (requirements.length !== 1) {
        return;
    }
    const amount = Number(requirements[0]![1] ?? requirements[0]![2]);
    return amount <= (kind === "office" ? 7 : 100) ? amount : undefined;
}
