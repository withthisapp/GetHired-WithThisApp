/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Test
 * @description Preferences Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Details } from "@get-hired/career-profile";
import {
    contextKind,
    learnRule,
    privacy,
    profileSuggestion,
    rulePrompt,
    suggestField,
    type Application,
    type Field,
} from "../src/index.ts";

const job = {
    id: "job",
    employer: "Example Media",
    description: "",
    location: "Mumbai",
    report: { title: "Engineer" },
} as Application;
function question(label: string, current = job): Field {
    const field = { id: "field", label, kind: "text", autocomplete: "", options: [] };
    return {
        ...field,
        decision: {
            confidence: 1,
            context: {
                job: current.id,
                kind: contextKind(field)!,
                approved: true,
                country: "India",
            },
        },
    };
}

test("pay rules require matching terms, a valid expiry and an empty destination at commit", () => {
    const field = question("Expected CTC");
    const input = { scope: rulePrompt(field, job, {})!.scope, until: "2099-01-01" };
    const pay = learnRule(field, job, {}, "1500000", input)!;
    assert.equal(pay.compensation?.[0]!.role, "Engineer");
    for (const terms of [{}, { until: "2020-01-01" }, { until: input.until, scope: "current" }]) {
        assert.equal(learnRule(field, job, {}, "100", { scope: input.scope, ...terms }), undefined);
    }
    assert.equal(learnRule(field, job, pay, "1600000", input), undefined);
    const next = { ...job, id: "two" };
    const ask = question("Desired annual CTC", next);
    assert.equal(profileSuggestion(ask, pay, next)?.value, "1500000");
    assert.equal(profileSuggestion(ask, pay, { ...next, report: { ...next.report, title: "Manager" } }), undefined);
    assert.equal(rulePrompt(question("Current CTC in LPA"), job, {}), undefined);
    assert.equal(rulePrompt({ ...field, unverified: true }, job, {}), undefined);
    assert.equal(rulePrompt(field, next, {}), undefined);
});

test("group membership leaves unrelated answers alone and never merges into an ambiguous rule", () => {
    const first = question("Are you currently employed by any agency within the Example network?");
    const save = (field: Field, value: string, data: Details) =>
        learnRule(field, job, data, value, { scope: rulePrompt(field, job, data)!.scope })!;
    const current = save(first, "No", {});
    assert.equal(profileSuggestion(question("Current Example Agency (if applicable)"), current, job)?.skip, true);
    const past = save(question("Have you previously worked at Example?"), "No", current);
    assert.equal(past.employment?.length, 1);
    assert.equal(past.employment?.[0]!.current, "No");
    const inclusive = question("Have you ever worked for Example as an employee or contractor?");
    assert.equal(profileSuggestion(inclusive, past, job)?.value, "");
    assert.equal(save(inclusive, "Yes", past).employment?.[0]!.contractorIncluded, "Yes");
    assert.equal(rulePrompt(inclusive, job, { employment: [...past.employment!, ...past.employment!] }), undefined);
});

test("travel and office limits are explicit, independent and tied to the work location", () => {
    const travel = question("Are you willing to travel up to 20%?");
    const office = question("Are you comfortable with 4 days in-office?");
    assert.equal(privacy(question("Can you work in the office 3 days per week?")), "review");
    assert.equal(privacy(question("Can you work in the United States?")), "manual");
    assert.equal(rulePrompt(question("Can you agree to 3 days in-office?"), job, {}), undefined);
    assert.equal(rulePrompt(question("Can you work in the office 2–3 days per week?"), job, {}), undefined);
    assert.equal(rulePrompt(question("Are you willing to travel 10 to 20%?"), job, {}), undefined);
    const scope = rulePrompt(travel, job, {})!.scope;
    assert.equal(learnRule(travel, job, {}, "Yes", { scope }), undefined);
    assert.equal(learnRule(travel, job, {}, "Yes", { scope, limit: 10 }), undefined);
    const data = learnRule(travel, job, {}, "Yes", { scope, limit: 25 })!;
    assert.equal(data.arrangements?.[0]!.days, undefined);
    assert.equal(profileSuggestion(office, data, job), undefined);
    const merged = learnRule(office, job, data, "No", { scope: rulePrompt(office, job, data)!.scope, limit: 3 })!;
    assert.equal(merged.arrangements?.[0]!.travel, 25);
    assert.equal(profileSuggestion(question("Are you comfortable with 3 days in-office?"), merged, job)?.value, "Yes");
    assert.equal(profileSuggestion(travel, merged, { ...job, location: "Chennai" }), undefined);
    assert.equal(rulePrompt(question("Are you willing to travel?"), job, {}), undefined);
});

test("Workday questionnaire rules bind the fact, place and live menu instead of matching generic wording", () => {
    const teach = { ...job, host: "example.workday.test", location: "Berlin" };
    const label = "How would you rate your English language skills?";
    const field: Field = {
        ...question(label),
        questionnaire: true,
        kind: "select",
        custom: true,
        decision: {
            confidence: 1,
            choices: ["C1", "B2"],
            context: { job: job.id, kind: "questionnaire", approved: true, fact: "language" },
        },
    };
    const input = { scope: rulePrompt(field, teach, {})!.scope, until: "2099-01-01" };
    const tentative = {
        ...field,
        decision: { confidence: 0.8, choices: ["C1", "B2"], context: { ...field.decision!.context!, approved: false } },
    };
    const details = learnRule(tentative, teach, {}, "C1", input)!;
    assert.equal(profileSuggestion(tentative, details, teach)?.value, "C1");
    assert.equal(profileSuggestion({ ...tentative, label: "English speaking test" }, details, teach), undefined);
    assert.equal(learnRule(field, teach, {}, "B1", input), undefined);
    assert.equal(learnRule(field, teach, details, "B2", input), undefined);
    const changed = { ...teach, id: "second", employer: "Other" };
    const next = {
        ...field,
        label: "English proficiency level",
        decision: {
            ...field.decision!,
            context: { ...field.decision!.context!, job: changed.id },
        },
    };
    assert.equal(profileSuggestion(next, details, changed)?.value, "C1");
    for (const target of [
        { ...next, label: "German proficiency" },
        { ...next, label: "English and German skills" },
        { ...next, decision: { ...next.decision, choices: ["C2"] } },
        { ...next, unverified: true },
    ]) {
        assert.equal(profileSuggestion(target, details, changed), undefined);
    }
    assert.equal(profileSuggestion(field, details, changed), undefined);
    assert.equal(
        profileSuggestion(next, { questionnaire: [{ ...details.questionnaire![0]!, until: "2000-01-01" }] }, changed),
        undefined,
    );
    const days: Field = {
        ...field,
        label: "What days can you teach?",
        kind: "textarea",
        decision: { confidence: 1, context: { ...field.decision!.context!, fact: "weekdays" } },
    };
    const weekly = learnRule(days, teach, {}, "Monday", { scope: rulePrompt(days, teach, {})!.scope })!;
    assert.equal(profileSuggestion(days, weekly, teach)?.value, "Monday");
    for (const other of [
        { ...teach, location: "Munich" },
        { ...teach, employer: "Different" },
        { ...teach, host: "other.workday.test" },
    ]) {
        assert.equal(profileSuggestion(days, weekly, other), undefined);
    }
    assert.equal(rulePrompt({ ...field, label: "Join the talent pool?" }, teach, {}), undefined);
});

test("local contact questions keep the applicant's current and requested locations separate", () => {
    const details = { fullName: "Alex Lee", fullLocation: "Chicago, IL", workLocation: "Austin, TX" };
    const name = { ...question("Your name *"), decision: undefined };
    const current: Field = {
        ...name,
        label: "Where are you located?",
        kind: "select",
        control: "autocomplete",
        custom: true,
    };
    const requested: Field = {
        ...name,
        label: "Which location are you applying for?",
        kind: "select",
        options: [details.fullLocation, details.workLocation].map((text) => ({ text, value: text })),
    };
    const suggest = (field: Field, source: Details = details) =>
        suggestField(field, undefined, undefined, {}, [], undefined, source);
    for (const [field, value] of [
        [name, details.fullName],
        [current, details.fullLocation],
        [requested, details.workLocation],
    ] as const) {
        const suggestion = suggest(field);
        assert.equal(suggestion.value, value);
        assert.equal(suggestion.policy.allowMatch, false);
    }
    assert.equal(suggest(requested, { fullLocation: details.fullLocation }).value, "");
    assert.equal(suggest(current, { workLocation: details.workLocation }).value, "");
    assert.equal(suggest({ ...name, help: "Electronic signature" }).value, "");
});

test("only split a confirmed two-part contact name, never an ambiguous or legal name", () => {
    const details = { fullName: "Alex Lee", preferredName: "Alex" };
    const value = (label: string, source: Details = details) =>
        suggestField({ ...question(label), decision: undefined }, undefined, undefined, {}, [], undefined, source)
            .value;
    assert.equal(value("First Name"), "Alex");
    assert.equal(value("Last Name"), "Lee");
    assert.equal(value("Last Name", { ...details, fullName: "Alex de Lee" }), "");
    assert.equal(value("First Name", { ...details, fullName: "Lee Alex" }), "");
    assert.equal(value("Legal First Name"), "");
});
