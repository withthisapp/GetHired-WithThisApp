/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Preferences
 * @description Countries
 */

import type { Details, Eligibility } from "@get-hired/career-profile";
import type { Field } from "../fields.ts";

const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
export function countryName(input: string) {
    const text = input.trim().replace(/\./g, "");
    if (/^(usa?|united states( of america)?)$/i.test(text)) {
        return "United States";
    }
    if (/^uk$/i.test(text)) {
        return "United Kingdom";
    }
    return /^[a-z]{2}$/i.test(text) ? (names.of(text.toUpperCase()) ?? text) : text;
}
export const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const same = (a: string, b: string) => key(countryName(a)) === key(countryName(b));
export const expired = (row: { until?: string | undefined }) =>
    !!row.until && Date.now() > new Date(row.until + "T23:59:59.999").getTime();
// Always include explicit country names in a posting. For city-only
// locations provide a bounded set of common markets for Luna to resolve.
const markets =
    "US CA GB IN IL AU DE FR ES IE NL JP SG IT NZ CH SE PL BR MX CN HK TW KR AE ZA AT DK FI NO PT PH ID BE AR TR VN PK NG TH MY CZ UA"
        .split(" ")
        .map(countryName);
const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const namesList = letters.flatMap((a) => letters.map((b) => names.of(a + b))).filter((name): name is string => !!name);
export function regionsFor(text: string) {
    const source = " " + key(text).replace(/[^\p{L}]+/gu, " ") + " ";
    return [
        ...new Set([...markets, ...namesList.filter((name) => source.includes(" " + key(name) + " ")).slice(0, 10)]),
    ];
}

// Resolve eligibility per question. A country named in one field must
// never supply the jurisdiction of a different field.
function namedCountries(text: string) {
    const source =
        " " +
        key(
            text.replace(/\b(?:U\.?S\.?(?:A\.?)?|USA)\b/g, "United States").replace(/\bU\.?K\b/g, "United Kingdom"),
        ).replace(/[^\p{L}]+/gu, " ") +
        " ";
    return [
        ...new Set(
            namesList.filter((name) => !["Georgia", "Jersey"].includes(name) && source.includes(" " + key(name) + " ")),
        ),
    ];
}

export function eligibilityCountry(field: Field, location: string, inferred?: string) {
    const named = namedCountries([field.label, field.help, field.group].join(" "));
    if (!named.length) {
        return inferred;
    }
    if (
        named.length !== 1 ||
        (inferred && !same(inferred, named[0]!)) ||
        namedCountries(location).some((name) => !same(name, named[0]!))
    ) {
        return;
    }
    return named[0];
}

export function sponsorship(row: Eligibility) {
    const { sponsorshipNow: now, sponsorshipLater: later, sponsorship: combined } = row;
    let calculated;
    if (now === "Yes" || later === "Yes") {
        calculated = "Yes";
    } else if (now === "No" && later === "No") {
        calculated = "No";
    } else {
        calculated = "";
    }
    return { value: calculated || combined, conflict: !!(combined && calculated && combined !== calculated) };
}

export function countryRecord(details: Details, country: string, employer: string) {
    const matches = details.eligibility?.filter((r) => same(r.country, country)) ?? [];
    const specific = matches.filter((r) => r.employer && key(r.employer) === key(employer));
    const rows = specific.length ? specific : matches.filter((r) => !r.employer);
    const row = rows[0];
    let issue;
    if (rows.length > 1 || (row && sponsorship(row).conflict)) {
        issue = "Conflicting answers";
    } else if (row && expired(row)) {
        issue = "Expired";
    } else {
        issue = undefined;
    }
    return { row, issue };
}
