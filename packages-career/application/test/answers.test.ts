/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Test
 * @description Answers Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { CareerProfile } from "@get-hired/career-profile";
import { memoryIssue } from "@get-hired/career-profile/answers";
import {
    type Application,
    authorize,
    privacy,
    contextKind,
    profileSuggestion,
    answerCondition,
    automaticMemory,
    semanticCandidate,
    memoryAdvice,
    applicationHistory,
    fieldPolicy,
    historyValue,
    savedForField,
    suggestField,
    type Field,
} from "../src/index.ts";
import { literalMeaning } from "@get-hired/career-profile/answers";
const origin = {
    source: "site" as const,
    meaning: literalMeaning("Question"),
    lifetime: "always" as const,
    updated: 1,
};
const field: Field = { id: "test", label: "Preferred contact number", kind: "text", autocomplete: "", options: [] };
const role = { title: "Engineer", organization: "Example", start: "", end: "" };
const fact = {
    id: "bullet",
    experienceId: "role",
    statement: "Implemented Redis caching.",
    status: "confirmed" as const,
    source: { type: "personal" as const, reference: "private note" },
    createdAt: "2026",
    updatedAt: "2026",
    confirmedAt: "2026",
    tags: [{ tagId: "tag", origin: "user" as const, status: "accepted" as const }],
};
const profile: CareerProfile = {
    revision: 1,
    experiences: [{ id: "role", kind: "work", ...role }],
    facts: [fact, { ...fact, id: "pending", statement: "Unverified claim", status: "unconfirmed", confirmedAt: null }],
    tags: [{ id: "tag", type: "technology", name: "Redis", aliases: ["Redis DB"], description: "" }],
};

test("automatic reuse requires an exact ordinary answer and respects edits and confirmation", () => {
    const saved = { id: "id", question: "Notice period?", answer: "Two weeks", ...origin, review: false };
    const policy = fieldPolicy({ ...field, label: "Notice period *" });
    assert.equal(policy.canBatch(saved.answer, saved), false);
    assert.equal(policy.canBatch(saved.answer, saved, undefined, true), true);
    assert.equal(policy.canBatch("One week", saved, undefined, true), false);
    assert.equal(policy.canBatch(saved.answer, saved, "shared", true), false);
    assert.equal(
        fieldPolicy({ ...field, label: "Availability" }).canBatch(saved.answer, saved, undefined, true),
        false,
    );
    assert.equal(
        fieldPolicy({ ...field, label: "Expected salary" }).canBatch("500", undefined, undefined, true),
        false,
    );
});

test("history dates use the requested month format and never invent an end date", () => {
    const entry = { ...applicationHistory(profile)[0]!, start: "2022-03", end: "present" };
    const date = { ...field, section: entry.kind, label: "Start date", hint: "MM/YYYY" };
    assert.equal(historyValue(date, entry), "03/2022");
    assert.equal(historyValue({ ...date, label: "End date" }, entry), "");
    assert.equal(historyValue({ ...date, label: "Start month" }, entry), "03");
    assert.equal(historyValue({ ...date, label: "Start year" }, entry), "2022");
});

test("automatic memory prefers reusable answers without broadening restricted or existing scopes", () => {
    const job = { id: "job", employer: "Example", location: "New York" };
    const decide = (label: string, match?: Parameters<typeof fieldPolicy>[1], context = job, location = false) => {
        const input = {
            ...field,
            label,
            ...(location && { meaning: { ...literalMeaning(label), context: "location" as const } }),
        };
        return automaticMemory(input, fieldPolicy(input, match), "Example", context);
    };
    assert.equal(decide("LinkedIn URL"), "linkedIn");
    assert.equal(decide("Notice period in days?", "ask"), "job");
    assert.equal(decide("Number of implementations?", "fact"), "shared");
    assert.equal(decide("Can you commute to our office?", undefined, job, true), "company");
    assert.equal(decide("Can you commute to our office?", undefined, { ...job, location: "" }, true), "job");
    assert.equal(decide("Why this role?", "question"), "job");
    assert.equal(decide("How did you hear about us?"), "job");
    for (const name of ["Salary", "Are you authorized to work?", "Gender", "I agree to the terms", "Access code"]) {
        assert.equal(decide(name), undefined);
    }
    const input = { ...field, label: "What is your notice period?" };
    assert.equal(
        automaticMemory(input, fieldPolicy(input), "2 weeks", job, {
            id: "saved",
            question: input.label,
            answer: "1 week",
            ...origin,
            review: false,
            jobId: job.id,
        }),
        "job",
    );
    const motivation = { ...field, label: "Why this company?" };
    assert.equal(automaticMemory(motivation, fieldPolicy(motivation), "Answer"), undefined);
});

test("scoped memories prefer the current job and never generalize location or schedule", () => {
    const job = { employer: "Example", location: "New York" };
    const input = {
        ...field,
        label: "Can you commute to our office?",
        help: "Three days per week",
        meaning: { ...literalMeaning("Commute"), context: "location" as const },
    };
    const condition = answerCondition(input, job);
    const shared = { id: "shared", ...origin, review: false, question: input.label, answer: "No", condition };
    const company = { ...shared, company: "example", id: "company", answer: "Yes" };
    const specific = { ...shared, condition: answerCondition(input, job, true), jobId: "job", id: "specific" };
    assert.equal(savedForField({ ...input, help: "Five days per week" }, [specific], "job", undefined, job), undefined);
    const answers = [shared, company, specific];
    assert.equal(savedForField(input, answers, "job", undefined, job), specific);
    assert.equal(savedForField(input, answers, "other", undefined, job), company);
    const stale = { ...company, lifetime: "30" as const, updated: 1 };
    assert.equal(savedForField(input, [stale, shared], "other", undefined, job), stale);
    assert.equal(fieldPolicy(input).canBatch("Yes", stale, undefined, true), false);
    assert.equal(savedForField(input, answers, "other", undefined, { ...job, employer: "Elsewhere" }), shared);
    assert.equal(savedForField(input, answers, "other", undefined, { ...job, location: "Seattle" }), undefined);
    assert.equal(savedForField({ ...input, help: "Five days per week" }, answers, "other", undefined, job), undefined);
    assert.equal(savedForField(input, answers, "other"), undefined);
    assert.equal(answerCondition({ ...input, group: input.label }, job), condition);
    assert.equal(semanticCandidate(shared), false);
    assert.equal(semanticCandidate(company), false);
    assert.equal(memoryAdvice(input).scope, "company");
    const employerOnly = { ...input, meaning: { ...input.meaning, context: "employer" as const } };
    assert.equal(fieldPolicy(employerOnly).canSave("shared", "Yes", "job", job), false);
    assert.equal(fieldPolicy(employerOnly).canSave("company", "Yes", "job", job), true);
    assert.equal(fieldPolicy(input).canSave("company", "Yes", "job", { employer: "Unknown" }), false);
});

test("expired dates and disputed answers prompt again without falling through to an automatic value", () => {
    const input = { ...field, label: "Notice period" };
    const item = {
        id: "a",
        ...origin,
        review: false,
        question: input.label,
        answer: "Yes",
        lifetime: "90" as const,
        updated: 1,
    };
    const result = suggestField(input, undefined, undefined, {}, [item], undefined, { noticePeriod: "Tomorrow" });
    assert.equal(result.value, "");
    assert.equal(result.issue, "expired");
    assert.equal(semanticCandidate(item), false);
    assert.equal(result.policy.canBatch("Yes", item, undefined, true), false);
    assert.equal(
        memoryIssue({
            ...item,
            updated: Date.now(),
            question: "Start date",
            meaning: { ...item.meaning, expiresOnAnswerDate: true },
            answer: "2000-01-01",
        }),
        "expired",
    );
    assert.equal(
        result.policy.canBatch("Yes", { ...item, updated: Date.now(), proposed: "No" }, undefined, true),
        false,
    );
});

test("application defaults separate phone, residence, work intent and country-specific reminders", () => {
    const details = {
        city: "Chicago",
        region: "Illinois",
        country: "United States",
        phoneCountry: "Canada +1",
        workLocation: "Seattle",
        currentJobTitle: "Community Programs Manager",
        website: "https://example.org/",
        eligibility: [{ country: "US", authorized: "Yes" as const, sponsorship: "No" as const }],
    };
    const read = (label: string, extra: Partial<Field> = {}) =>
        suggestField({ ...field, label, ...extra }, undefined, undefined, {}, [], undefined, details);
    assert.equal(read("Country", { phoneCountry: true }).value, "Canada +1");
    assert.equal(read("Country").value, "United States");
    assert.equal(read("What is your current country of residence?").value, "United States");
    assert.equal(read("Where are you currently located?").value, "Chicago, Illinois, United States");
    assert.equal(read("LinkedIn Profile").policy.allowMatch, false);
    assert.equal(read("GitHub URL").policy.contact, "github");
    const title = read("Current or Most Recent Title:");
    assert.equal(title.value, details.currentJobTitle);
    assert.equal(title.policy.allowMatch, false);
    assert.equal(read("Desired job title:").value, "");
    assert.equal(read("Online Portfolio or Website URL (Optional)").value, details.website);
    assert.equal(read("Location (City)").value, "Chicago, Illinois, United States");
    const location = {
        ...field,
        label: "Current location",
        kind: "select",
        options: [{ text: "Chicago, IL, USA", value: "1" }],
    };
    const match = (country: string, region = "Illinois") =>
        suggestField(location, undefined, undefined, {}, [], undefined, {
            ...details,
            country,
            region,
            fullLocation: "Chicago, IL",
        }).value;
    assert.equal(match("US"), "Chicago, IL, USA");
    assert.equal(match("Canada"), "");
    assert.equal(match("US", "Indiana"), "");
    location.options.push({ text: "Chicago, Illinois, United States", value: "2" });
    assert.equal(match("USA"), "");
    const work = { ...field, label: "From where do you intend to work?" };
    assert.equal(read(work.label).value, "Seattle");
    assert.ok(read(work.label).policy.canSave("job", "Boston", "job1"));
    const saved = { id: "id", jobId: "job1", question: work.label, answer: "Boston", ...origin, review: false };
    assert.equal(savedForField(work, [saved], "job1", "workLocation")?.answer, "Boston");
    assert.equal(savedForField(work, [saved], "job2", "workLocation"), undefined);
    assert.equal(read("State", { kind: "select", options: [{ text: "IL", value: "1" }] }).value, "IL");
    const question = read("Are you legally authorized to work in the United States of America?");
    assert.equal(question.value, "Yes");
    assert.equal(question.policy.canBatch("Yes"), false);
    assert.equal(read("Are you authorized to work in Canada?").value, "");
    assert.equal(read("Do you require sponsorship in the US?").value, "No");
    assert.equal(read("Do you currently require sponsorship in the US?").value, "");
    assert.equal(read("Do you require sponsorship in the US?", { siteOnly: true }).policy.canFill("Yes", true), false);
});

test("country answers never cross jobs, expiry, polarity or sponsorship periods without a fresh matching decision", () => {
    const job = { id: "us-job", employer: "Example", location: "New York" } as Application;
    const row = {
        country: "USA",
        authorized: "Yes",
        sponsorship: "",
        sponsorshipNow: "No",
        sponsorshipLater: "Yes",
        auto: true,
    } as const;
    const read = (label: string, changes = {}, country = "United States", id = job.id) => {
        const kind = contextKind({ ...field, label });
        return profileSuggestion(
            {
                ...field,
                label,
                decision: {
                    confidence: 1,
                    context: kind && { job: id, country, approved: true, kind },
                },
            },
            { eligibility: [{ ...row, ...changes }] },
            job,
        )?.value;
    };
    const combined = "Will you now or in the future require visa sponsorship?";
    assert.equal(read(combined), "Yes");
    assert.equal(read("Do you currently need visa sponsorship?"), "No");
    assert.equal(read("Will you require visa sponsorship later?"), "Yes");
    assert.equal(read("Are you authorized to work in the country you are applying?"), "Yes");
    assert.equal(read("Are you authorized to work in Canada?"), undefined);
    assert.equal(read("Are you authorized to work without sponsorship?"), undefined);
    assert.equal(read(combined, {}, "United States", "old-job"), undefined);
    for (const change of [
        { sponsorship: "No" },
        { until: "2020-01-01" },
        { auto: false },
        { employer: "Different" },
        { sponsorshipLater: "" },
    ]) {
        assert.equal(read(combined, change), "");
    }
    assert.equal(read("Do you currently need visa sponsorship?", { sponsorshipNow: "", sponsorship: "Yes" }), "");
});

test("preference reuse isolates salary terms, employer groups, location requirements and opt-in disclosures", () => {
    const job = {
        id: "job",
        employer: "Example Media",
        location: "Mumbai",
        report: { title: "Senior Engineer" },
        description: "Travel up to 20%",
    } as Application;
    const read = (label: string) => {
        const kind = contextKind({ ...field, label });
        return profileSuggestion(
            {
                ...field,
                label,
                decision: {
                    confidence: 1,
                    context: kind && { job: job.id, country: "India", approved: true, kind },
                },
            },
            {
                compensation: [
                    {
                        country: "IN",
                        kind: "expected CTC",
                        role: "Senior Engineer",
                        period: "annual",
                        amount: "1000000",
                        currency: "INR",
                        until: "2099-01-01",
                    },
                ],
                employment: [
                    {
                        company: "Example",
                        aliases: "Example Media",
                        current: "No",
                        agency: "Old",
                        previous: "No",
                        contractorIncluded: "Yes",
                    },
                ],
                arrangements: [{ location: "Mumbai", days: 3, travel: 25 }],
                disclosures: { pronouns: "she/her" },
            },
            job,
        )?.value;
    };
    assert.equal(read("Expected CTC"), "1000000");
    assert.equal(read("Expected monthly CTC"), undefined);
    assert.equal(read("Expected CTC USD"), undefined);
    job.report.title = "Engineer";
    assert.equal(read("Expected CTC"), undefined);
    assert.equal(read("Have you ever worked for Example as an employee or contractor?"), "Yes");
    assert.equal(read("Have you previously worked at Example?"), "No");
    assert.equal(read("Current Example agency (if applicable)"), "");
    const agency = {
        ...field,
        label: "Current Example agency (if applicable)",
        decision: {
            confidence: 1,
            context: { job: job.id, approved: true, kind: "employment" as const },
        },
    };
    const details = {
        employment: [
            {
                company: "Example",
                aliases: "Example Media",
                current: "No" as const,
                agency: "",
                previous: "" as const,
                contractorIncluded: "" as const,
            },
        ],
    };
    agency.decision.context.approved = false;
    assert.equal(profileSuggestion(agency, details, job)?.skip, true);
    assert.equal(
        profileSuggestion({ ...agency, label: "Have you previously worked at Example?" }, details, job),
        undefined,
    );
    agency.decision.context.approved = true;
    assert.equal(profileSuggestion({ ...agency, required: true }, details, job)?.skip, false);
    assert.equal(read("Are you comfortable with 5 days in-office?"), "No");
    assert.equal(read("Are you willing to travel per the job description?"), "Yes");
    job.location = "Chennai";
    assert.equal(read("Are you comfortable with 5 days in-office?"), undefined);
    assert.equal(read("Pronouns"), "she/her");
    assert.equal(read("Gender"), undefined);
    assert.equal(read("I consent to sharing my pronouns"), undefined);
});

test("overlapping roles count once and multiple current jobs need an explicit employer", () => {
    const history = applicationHistory(profile);
    const work = [
        { ...history[0]!, start: "2020-01", end: "2023-01" },
        { ...history[0]!, start: "2021-01", end: "2024-01" },
    ];
    const read = (label: string) =>
        suggestField({ ...field, label }, undefined, undefined, {}, [], undefined, {}, work).value;
    assert.equal(read("Years of experience"), "4");
    work[1]!.end = "present";
    assert.equal(read("Current company"), "Example");
    work[0]!.end = "present";
    assert.equal(read("Current company"), "");
});

test("sensitive answers require confirmation and declarations stay manual", () => {
    const salary = fieldPolicy({ ...field, label: "Expected salary" });
    assert.equal(salary.canFill("reviewed"), false);
    assert.equal(salary.canFill("reviewed", true), true);
    for (const label of [
        "I certify my work authorization",
        "Voluntary self-identification",
        "Gender",
        "Passport number",
    ]) {
        assert.equal(fieldPolicy({ ...field, label }).canFill("reviewed", true), false);
    }
});

test("authorization rejects a fabricated batch value, a stale upload and a final transition", () => {
    const contact = { ...field, label: "Full name" };
    const base = { action: "local" as const, field: contact, expected: "Alex", reserved: false, value: "Alex" };
    assert.equal(authorize(base), "Alex");
    assert.equal(authorize({ ...base, value: "Injected" }), undefined);
    assert.equal(authorize({ ...base, reserved: true }), undefined);
    const document = {
        action: "document" as const,
        enabled: true,
        boundJob: "a",
        job: "a",
        expected: "pdf",
        live: "pdf",
    };
    assert.ok(authorize(document));
    assert.ok(!authorize({ ...document, enabled: false }));
    assert.ok(!authorize({ ...document, boundJob: undefined }));
    assert.ok(!authorize({ ...document, job: "b" }));
    assert.ok(!authorize({ ...document, live: "other" }));
    const move = {
        action: "next_step" as const,
        approved: "next_step",
        live: "next",
        expected: "next",
        enabled: true,
        final: false,
    };
    assert.ok(authorize(move));
    assert.ok(!authorize({ ...move, final: true }));
    assert.ok(!authorize({ ...move, approved: "ready_to_submit" }));
});

test("visa protection does not classify fragments of unrelated words as immigration questions", () => {
    assert.equal(privacy({ label: "¿Cuántos empleados supervisas actualmente?" }), undefined);
    assert.equal(privacy({ label: "Will you need a visa?" }), "review");
});
