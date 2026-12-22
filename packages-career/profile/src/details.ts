/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Details
 */

import { z } from "zod";

export const contacts = {
    fullName: "Full name",
    firstName: "First name",
    lastName: "Last name",
    email: "Email",
    phone: "Phone",
    city: "City",
    region: "State or province",
    country: "Country",
    postalCode: "Postal code",
    linkedIn: "LinkedIn",
    website: "Website",
    github: "GitHub",
    headline: "Professional headline",
};
export type Contact = keyof typeof contacts;
export const contactLimit = 250;
// Application-only fields share the local details record, never the resume
// header or the resume import model's contact vocabulary.
export const applicationFields = {
    ...contacts,
    preferredName: "Preferred first name",
    prefix: "Name prefix",
    street: "Street address",
    phoneCountry: "Phone country and dial code",
    phoneType: "Phone device type",
    extension: "Phone extension",
    fullLocation: "Full location",
    portfolio: "Portfolio URL",
    otherWebsite: "Other website",
    currentCompany: "Current company",
    currentJobTitle: "Current job title",
    yearsExperience: "Years of experience",
    startDate: "Earliest start date",
    noticePeriod: "Notice period",
    searchStatus: "Job search status",
    workLocation: "Intended work location",
    relocation: "Willing to relocate",
    commute: "Commute preference",
    workMode: "Preferred work arrangement",
    source: "Default application source",
    referrer: "Referrer name",
} as const;
export type ApplicationKey = keyof typeof applicationFields;
const contactText = z.string().max(contactLimit);
const choice = z.enum(["", "Yes", "No"]);
const scope = z.string().trim().min(1).max(100);
const expiry = z.iso.date().optional();
const eligibility = z.strictObject({
    country: scope,
    authorized: choice,
    sponsorship: choice,
    sponsorshipNow: choice.optional(),
    sponsorshipLater: choice.optional(),
    auto: z.boolean().optional(),
    until: expiry,
    employer: contactText.optional(),
});
export type Eligibility = z.infer<typeof eligibility>;
export const disclosures = {
    gender: "Gender identity",
    race: "Race",
    hispanic: "Hispanic or Latino",
    veteran: "Veteran status",
    pronouns: "Pronouns",
} as const;
export const payKinds = ["current CTC", "expected CTC", "current base", "expected base"] as const;
const compensation = z
    .strictObject({
        kind: z.enum(payKinds),
        country: scope,
        currency: z.string().regex(/^[A-Z]{3}$/),
        period: z.enum(["annual", "monthly", "hourly"]),
        amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
        role: contactText,
        until: z.iso.date(),
    })
    .refine((r) => !r.kind.startsWith("expected") || !!r.role.trim());
const employment = z.strictObject({
    company: scope,
    aliases: contactText,
    current: choice,
    agency: contactText,
    previous: choice,
    contractorIncluded: choice,
    until: expiry,
});
const arrangement = z
    .strictObject({
        location: scope,
        days: z.int().min(0).max(7).optional(),
        travel: z.int().min(0).max(100).optional(),
        until: expiry,
    })
    .refine((r) => r.days !== undefined || r.travel !== undefined);
export const questionnaireFacts = {
    residence: "Primary residence",
    degree: "Highest completed degree",
    language: "Language proficiency",
    affiliation: "Employee or freelancer history",
    partner: "Current practice partner employment",
    campuses: "In-person teaching campuses",
    nearest: "Preferred campus group",
    weekdays: "Teaching weekdays",
    modules: "Other teaching modules",
} as const;
export type QuestionnaireFact = keyof typeof questionnaireFacts;
const questionnaire = z.strictObject({
    fact: z.enum(Object.keys(questionnaireFacts) as QuestionnaireFact[]),
    prompt: z.string().max(3000).optional(),
    scope: z.string().trim().min(1).max(500),
    answer: z.string().trim().min(1).max(1000),
    until: expiry,
});
export const detailsSchema = z
    .strictObject({
        ...(Object.fromEntries(Object.keys(applicationFields).map((k) => [k, contactText])) as Record<
            ApplicationKey,
            typeof contactText
        >),
        compensation: z.array(compensation).max(50).optional(),
        employment: z.array(employment).max(50).optional(),
        questionnaire: z
            .array(questionnaire)
            .max(100)
            .refine((rows) => new Set(rows.map((row) => JSON.stringify([row.fact, row.scope]))).size === rows.length)
            .optional(),
        arrangements: z.array(arrangement).max(50).optional(),
        disclosures: z
            .partialRecord(z.enum(Object.keys(disclosures) as (keyof typeof disclosures)[]), contactText)
            .optional(),
        letter: z.enum(["skip", "preview", "attach"]).optional(),
        additional: z.boolean().optional(),
        eligibility: z
            .array(eligibility)
            .max(50)
            .refine(
                (rows) =>
                    new Set(
                        rows.map((r) =>
                            JSON.stringify([r.country.toLowerCase(), r.employer?.trim().toLowerCase() || ""]),
                        ),
                    ).size === rows.length,
            ),
    })
    .partial();
export type Details = z.infer<typeof detailsSchema>;
