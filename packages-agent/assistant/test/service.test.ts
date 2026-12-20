/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Service Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { UsageEvent } from "@get-hired/agent-settings";
import { chatWithProfile } from "../src/profile.ts";
import { extractResume } from "../src/import.ts";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import { applyChange, type CareerProfile } from "@get-hired/career-profile";
import { memoryIssue } from "@get-hired/career-profile/answers";
import {
    type Application,
    contextKind,
    profileSuggestion,
    answerCondition,
    memoryTarget,
    automaticMemory,
    semanticCandidate,
    memoryAdvice,
    applicationHistory,
    fieldPolicy,
    historyValue,
    localMapping,
    savedForField,
    suggestField,
    type Field,
} from "@get-hired/career-application";
import {
    AssistantError,
    flowInput,
    planApplication,
    matchFields,
    matchOption,
    menuRecovery,
    runAssistant,
    writeWithEvidence,
} from "../src/service.ts";

// Pi consumes a Responses event stream, including the terminal usage record.
function toolResponse(name: string, args: unknown) {
    const item = {
        type: "function_call",
        id: "fc_example",
        call_id: "call_example",
        name,
        arguments: JSON.stringify(args),
    };
    const response = {
        status: "completed",
        output: [item],
        usage: {
            input_tokens: 200,
            output_tokens: 50,
            total_tokens: 250,
            output_tokens_details: { reasoning_tokens: 30 },
        },
    };
    const events = [
        { type: "response.output_item.done", output_index: 0, item },
        { type: "response.completed", response },
    ];
    return new Response(events.map((event) => "data: " + JSON.stringify(event) + "\n\n").join(""), {
        headers: { "Content-Type": "text/event-stream" },
    });
}

const client = { key: "fixture", signal: new AbortController().signal, record: () => {} };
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
    const saved = { id: "id", question: "Notice period?", answer: "Two weeks", review: false };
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

test("exact history columns resolve per row and only ambiguous columns reach Luna", async (t) => {
    const entry = { ...applicationHistory(profile)[0]!, kind: "education" as const, start: "2021-09", end: "2025-06" };
    const columns = ["School", "Degree", "Start month", "Start year", "End month", "End year"].map((label) => ({
        ...field,
        section: entry.kind,
        id: label,
        label,
    }));
    const batches: string[][] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const input = JSON.parse(JSON.parse(String(init.body)).input);
        batches.push(input.map((item: Field) => item.label));
        return Response.json({ answers: [] });
    });
    await matchFields(client, columns);
    assert.equal(batches.length, 0);
    assert.deepEqual(
        columns.map((c) => historyValue(c, entry)),
        ["Example", "Engineer", "09", "2021", "06", "2025"],
    );
    await matchFields(client, [
        ...columns,
        { ...columns[0]!, id: "extra", help: "City of the institution" },
        { ...columns[0]!, id: "protected", help: "Name of sponsoring institution" },
        { ...field, id: "other", label: "Institution", section: "work" },
    ]);
    assert.deepEqual(batches, [["School", "Institution"]]);
});

test("Luna can pause a guest step but cannot select a different action, disclose protected controls or enable upload", async (t) => {
    assert.equal(localMapping({ ...field, label: "Full name✱" }), "fullName");
    assert.equal(localMapping({ ...field, label: "Email✱" }), "email");
    const input = flowInput("fill_fields", {
        guest: true,
        job: true,
        fields: [
            { ...field, label: "Why this job?", hint: "Private hint" },
            { ...field, label: "Expected salary" },
        ],
    });
    let choice = "fill_fields";
    let confidence = 0.95;
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /Private hint|Expected salary/);
        const body = JSON.parse(String(init.body));
        assert.equal(body.model, "gpt-6-luna");
        assert.deepEqual(
            body.questions.map((q: { name: string }) => q.name),
            ["action", "stage"],
        );
        return Response.json({
            answers: [
                { name: "action", type: "choice", choice, confidence },
                { name: "stage", type: "predicate", probability: 0.99 },
                { name: "attach", type: "predicate", probability: 0.98 },
            ],
        });
    });
    assert.deepEqual(await planApplication(client, input), {
        kind: "plan",
        action: "fill_fields",
        prepare: true,
        answer: true,
        attach: false,
    });
    for (choice of ["next_step", "submit", "wait_for_user"]) {
        assert.deepEqual(await planApplication(client, input), {
            kind: "plan",
            action: "wait_for_user",
            prepare: false,
            answer: false,
            attach: false,
        });
    }
    choice = "fill_fields";
    confidence = 0.8;
    assert.equal((await planApplication(client, input)).action, "wait_for_user");
});

test("field decisions scope memory, suppress conditional follow-ups and remap cached columns to live IDs", async (t) => {
    const cache = new Map();
    const row: Field = { ...field, id: "work", label: "Employing institution", section: "work", row: 0 };
    const question = { ...field, label: "Which business unit would you prefer?" };
    const follow = { ...field, id: "follow", label: "Elaborate on your previous answer." };
    const fetch = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const data = JSON.parse(String(init.body));
        assert.equal(data.model, "gpt-6-luna");
        const codes: Record<string, string> = {
            f0: "organization",
            f1: "preference",
            scope1: "company",
            ttl1: "30",
            f2: "question",
            scope2: "dependent",
        };
        return Response.json({
            answers: data.questions.map(({ name }: { name: string }) => ({
                name,
                type: "choice",
                choice: codes[name] ?? "always",
                confidence: 0.98,
            })),
        });
    });
    const result = await matchFields(client, [row, question, follow], [], cache);
    const scoped = { ...question, decision: result.decisions?.test };
    const policy = fieldPolicy(scoped, result.matches.test);
    assert.equal(automaticMemory(scoped, policy, "Research", { id: "role", employer: "Example" }), "company");
    assert.equal(memoryAdvice(scoped, policy.mapping).duration, "30");
    assert.equal(
        savedForField(scoped, [{ id: "old", question: scoped.label, answer: "Design", review: false }]),
        undefined,
    );
    const conditional = { ...follow, decision: result.decisions?.follow };
    const blocked = fieldPolicy(conditional, result.matches.follow);
    assert.equal(blocked.allowDraft, false);
    assert.equal(blocked.canBatch("Yes"), false);
    assert.equal(automaticMemory(conditional, blocked, "Yes"), undefined);
    const next = { ...row, id: "new" };
    const hit = await matchFields(client, [next], [], cache);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(hit.decisions?.new?.cached, true);
    assert.equal(historyValue({ ...next, decision: hit.decisions?.new }, applicationHistory(profile)[0]!), "Example");
    await matchFields(client, [{ ...next, help: "Use legal name only" }], [], cache);
    assert.equal(fetch.mock.callCount(), 2);
});

test("repeated history columns share one classification across batches and resolve their own rows", async (t) => {
    const rows: Field[] = Array.from({ length: 9 }, (_, row) => ({
        ...field,
        id: "row" + row,
        label: "Institution",
        section: "work",
        row,
    }));
    const entry = applicationHistory(profile)[0]!;
    const history = rows.map(({ id }) => ({ ...entry, organization: "Employer " + id }));
    const requests: string[][] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        requests.push(body.questions.map((q: { name: string }) => q.name));
        return Response.json({
            answers: [
                { name: "f0", type: "choice", choice: "organization", confidence: 0.99 },
                { name: "f1", type: "choice", choice: "location", confidence: 0.99 },
            ],
        });
    });
    const result = await matchFields(client, [
        ...rows,
        { ...rows[0]!, id: "city", help: "City of the institution" },
        { ...rows[0]!, id: "protected", hint: "bank" },
    ]);
    assert.deepEqual(requests, [["f0", "f1"]]);
    assert.equal(result.decisions?.city?.column, "location");
    assert.equal(result.matches.protected, undefined);
    assert.notEqual(result.decisions?.row0, result.decisions?.row8);
    for (const row of rows) {
        const input = { ...row, decision: result.decisions?.[row.id] };
        const item = suggestField(input, result.matches[row.id], undefined, {}, [], undefined, {}, history);
        assert.equal(item.value, "Employer " + row.id);
    }
});

test("entry requires independent agreement on page stage and button intent", async (t) => {
    const input = flowInput("open_application", { link: "Application", job: true });
    let stage = 0.99,
        intent = 0.2;
    t.mock.method(globalThis, "fetch", async () =>
        Response.json({
            answers: [
                { name: "action", type: "choice", choice: "open_application", confidence: 0.99 },
                { name: "stage", type: "predicate", probability: stage },
                { name: "intent", type: "predicate", probability: intent },
            ],
        }),
    );
    assert.equal((await planApplication(client, input)).action, "wait_for_user");
    stage = 0.1;
    intent = 0.99;
    assert.equal((await planApplication(client, input)).action, "wait_for_user");
    stage = 0.99;
    assert.equal((await planApplication(client, input)).action, "open_application");
});

test("form decisions exclude sensitive fields and fail closed on low confidence or unsupported choices", async (t) => {
    const sensitive = [
        "Will you require sponsorship?",
        "Desired salary",
        "Gender",
        "Work authorization",
        "Current annual CTC",
    ];
    const inputs = sensitive.map((label) => ({ ...field, label, autocomplete: "name" }));
    for (const input of inputs) {
        assert.equal(localMapping(input), "manual");
    }
    let confidence = 0.5;
    let choice = "phone";
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        if (String(url).endsWith("/responses")) {
            assert.doesNotMatch(
                String(init.body),
                /sponsorship|Desired salary|Gender|Work authorization|Current annual CTC/,
            );
            return toolResponse("review_matches", { accept: ["f0"] });
        }
        assert.equal(url, "https://api.openai.com/v1/decisions");
        const body = JSON.parse(String(init.body));
        assert.equal(body.model, "gpt-6-luna");
        assert.deepEqual(
            body.questions.map((q: { name: string }) => q.name),
            ["f0", "scope0", "ttl0", "source0"],
        );
        assert.deepEqual(JSON.parse(body.input), [{ field: "f0", label: field.label, kind: "text" }]);
        return Response.json({ answers: [{ name: "f0", type: "choice", choice, confidence }] });
    });
    const match = () => matchFields(client, [field, ...inputs]);
    assert.deepEqual((await match()).matches, { test: "ask" });
    assert.equal(fieldPolicy(field, "ask").canBatch("Guessed"), false);
    assert.equal(fieldPolicy(field, "ask").canFill("Explicit"), true);
    confidence = 0.99;
    assert.deepEqual((await match()).matches, { test: "phone" });
    choice = "submit";
    assert.deepEqual(await match(), { kind: "matches", matches: { test: "manual" } });
});

test("an explicit rejected source cannot authorize a profile value or leak the rejected text", async (t) => {
    const calls: UsageEvent[] = [];
    const measured = { ...client, record: (event: UsageEvent) => calls.push(event) };
    const category = { name: "f0", type: "choice", choice: "phone", confidence: 0.99 };
    const source = { ...category, name: "source0", choice: "profile_detail" };
    let sources = [source];
    t.mock.method(globalThis, "fetch", async () => Response.json({ answers: [category, ...sources] }));
    for (const [reason, entries] of [
        ["low_confidence", [{ ...source, confidence: 0.23 }]],
        ["duplicate", [source, source]],
        ["not_offered", [{ ...source, choice: "private response" }]],
    ] as const) {
        sources = [...entries];
        assert.deepEqual((await matchFields(measured, [field])).matches, { test: "ask" });
        const details = calls.at(-1)?.decisions;
        assert.equal(details?.find((d) => d.slot === "f0")?.reason, "source_rejected");
        assert.equal(details?.find((d) => d.slot === "source0")?.reason, reason);
        assert.doesNotMatch(JSON.stringify(details), /private response|Preferred contact number/i);
    }
    sources = [source];
    assert.deepEqual((await matchFields(measured, [field])).matches, { test: "phone" });
});

test("a saved-answer comparison cannot supply a missing field decision on another request", async (t) => {
    const calls: UsageEvent[] = [];
    const measured = { ...client, record: (event: UsageEvent) => calls.push(event) };
    const saved = { id: "memory-id", question: "What is your notice period?" };
    const next = { ...field, label: "How much notice must you give?" };
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const [first] = JSON.parse(String(init.body)).questions;
        return Response.json({
            answers:
                first.name === "f0"
                    ? []
                    : [
                          { name: "f0", type: "choice", choice: "phone", confidence: 1 },
                          { name: first.name, type: "choice", choice: "different", confidence: 0.98 },
                      ],
        });
    });
    assert.deepEqual((await matchFields(measured, [next], [saved])).matches, { test: "manual" });
    assert.deepEqual(
        calls.map((c) => c.decisions?.[0]?.reason),
        ["missing", "different"],
    );
    assert.doesNotMatch(JSON.stringify(calls), /memory-id|phone|notice/i);
});

test("only equivalent shared question labels reach Luna and Sol, and Sol can veto reuse", async (t) => {
    const saved = { id: "local-id", question: "What is your notice period?", answer: "Private answer", review: false };
    const next = { ...field, label: "How much notice must you give?" };
    let accept = true;
    let confidence = 0.98;
    let category = "temporaryPreference";
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /Private answer|local-id|Salary/);
        if (url.endsWith("/decisions")) {
            const [first] = JSON.parse(String(init.body)).questions;
            if (first.name === "f0") {
                assert.doesNotMatch(JSON.stringify(first), /notice period/);
                return Response.json({
                    answers: [
                        {
                            name: "f0",
                            type: "choice",
                            confidence: category === "manual" ? 0.49 : 0.96,
                            choice: category,
                        },
                    ],
                });
            }
            assert.equal(first.name, "reuse0_0");
            assert.deepEqual(
                first.choices.map((c: { value: string }) => c.value),
                ["equivalent", "convertible", "context_dependent", "different", "insufficient_evidence"],
            );
            return Response.json({ answers: [{ name: first.name, type: "choice", confidence, choice: "equivalent" }] });
        }
        assert.match(String(init.body), /notice period/);
        return toolResponse("review_matches", { accept: accept ? ["f0"] : [] });
    });
    const decide = () => matchFields(client, [next], [saved, { id: "hidden", question: "Salary" }]);
    const match = await decide();
    assert.ok(match.kind === "matches");
    assert.equal(savedForField(next, [saved], undefined, match.matches.test)?.answer, saved.answer);
    assert.equal(savedForField(next, [{ ...saved, jobId: "other" }], "current", match.matches.test), undefined);
    assert.equal(
        savedForField({ ...next, label: "Why this company?" }, [saved], undefined, match.matches.test),
        undefined,
    );
    const reuse = fieldPolicy(next, match.matches.test);
    assert.equal(reuse.canBatch(saved.answer, saved, undefined, true), true);
    assert.equal(reuse.canBatch(saved.answer, saved, undefined, false), false);
    assert.equal(reuse.canBatch(saved.answer, { ...saved, jobId: "different" }, undefined, true), false);
    // Only the first field received approval to reuse the saved answer.
    const repeated = await matchFields(client, [next, { ...next, id: "second" }], [saved]);
    assert.deepEqual(repeated.matches.test, { answerId: saved.id });
    assert.equal(repeated.matches.second, "manual");
    category = "manual";
    assert.deepEqual((await decide()).matches, match.matches);
    confidence = 0.8;
    const uncertain = await decide();
    assert.ok(uncertain.kind === "matches");
    const suggestion = suggestField(next, uncertain.matches.test, undefined, {}, [saved]);
    assert.equal(suggestion.value, saved.answer);
    assert.equal(suggestion.policy.canBatch(saved.answer, saved, undefined, true), false);
    assert.equal(suggestion.policy.canFill(saved.answer), true);
    accept = false;
    assert.deepEqual((await decide()).matches, { test: "ask" });
});

test("unrelated fields and unit-incompatible memories do not change the question comparison prompt", async (t) => {
    const inputs: string[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        if (body.questions[0].name.startsWith("reuse")) {
            inputs.push(String(init.body));
        }
        return Response.json({ answers: [] });
    });
    const target = { ...field, label: "Notice Period ( In Days )" };
    const saved = { id: "original", question: "What is your notice period (in days)?" };
    await matchFields(client, [target], [saved]);
    await matchFields(
        client,
        [{ ...field, id: "other", label: "LinkedIn Profile" }, target],
        [
            ...Array.from({ length: 24 }, (_, i) => ({
                id: "years" + i,
                question: "Years of industry experience " + i,
            })),
            saved,
        ],
    );
    assert.equal(inputs.length, 2);
    assert.equal(inputs[0], inputs[1]);
});

test("a reviewed conversion is exact, local and never replaces the original unit", async (t) => {
    const target = { ...field, label: "Notice period in weeks", kind: "number" };
    const days = { id: "local-days", question: "Notice in days?", answer: "14", review: false };
    let relation = "equivalent";
    const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /local-days|"14"/);
        if (url.endsWith("/responses")) {
            return toolResponse("review_matches", { accept: ["f0"] });
        }
        const [first] = JSON.parse(String(init.body)).questions;
        if (first.type === "predicate" && relation === "convertible") {
            return Response.json({ answers: [{ name: first.name, type: "predicate", probability: 0.98 }] });
        }
        return Response.json({
            answers: [
                {
                    name: first.name,
                    type: "choice",
                    confidence: 0.98,
                    choice: first.name === "f0" ? "temporaryPreference" : relation,
                },
            ],
        });
    });
    const match = async () => (await matchFields(client, [target], [days])).matches.test;
    assert.equal(await match(), "temporaryPreference");
    assert.equal(fetch.mock.callCount(), 2);
    relation = "convertible";
    const mapping = await match();
    const suggestion = suggestField(target, mapping, undefined, {}, [days]);
    assert.equal(suggestion.value, "2");
    assert.equal(suggestion.policy.canBatch("2", days, undefined, true), true);
    assert.equal(suggestion.policy.canBatch("14", days, undefined, true), false);
    assert.equal(memoryTarget(target, [days], "shared", undefined, undefined, mapping)?.previous, undefined);
    for (const answer of ["15", "14 working days", "2-4", ""]) {
        assert.equal(suggestField(target, mapping, undefined, {}, [{ ...days, answer }]).value, "");
    }
    assert.equal(
        suggestField({ ...target, label: "Notice in business weeks" }, mapping, undefined, {}, [days]).value,
        "",
    );
    assert.equal(suggestField(target, { answerId: days.id }, undefined, {}, [days]).value, "");
});

test("an exact applicable memory survives an uncertain category, but never bypasses a local restriction", async (t) => {
    t.mock.method(globalThis, "fetch", () => {
        throw new Error("Unnecessary model request");
    });
    for (const [label, answer] of [
        ["How many OAF Project implementations have you worked on?", "0"],
        ["How many years of experience as an Oracle Fusion Financial Technical Consultant do you have?", "0"],
        ["Years of Industry Experience", "6"],
    ] as const) {
        const target = { ...field, label, kind: "number" };
        const saved = { id: "local", question: label.toUpperCase() + " *", answer, review: false };
        const result = await matchFields(client, [target], [saved]);
        assert.deepEqual(result.matches.test, { answerId: saved.id });
        const suggestion = suggestField(target, "ask", undefined, {}, [saved]);
        assert.equal(suggestion.value, answer);
        assert.equal(suggestion.policy.canBatch(answer, suggestion.saved, undefined, true), true);
        assert.equal(suggestion.policy.canBatch(answer, undefined, undefined, true), false);
        for (const invalid of [
            { proposed: "1" },
            { lifetime: "30" as const, updated: 1 },
            { review: true },
            { answer: "unknown" },
        ]) {
            const stale = { ...saved, ...invalid };
            assert.equal(suggestion.policy.canBatch(stale.answer, stale, undefined, true), false);
        }
        assert.equal(savedForField({ ...target, help: "In Europe only" }, [saved]), undefined);
        assert.equal(
            savedForField({ ...target, decision: { scope: "dependent", confidence: 0.99 } }, [saved]),
            undefined,
        );
    }
});

test("Luna chooses a supported source independently, without disclosing profile values or calculating skill years", async (t) => {
    let source = "deterministic_calculation",
        category = "yearsExperience";
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /Example Labs|2020-01|private note/);
        return Response.json({
            answers: [
                { name: "f0", type: "choice", choice: category, confidence: 0.98 },
                { name: "source0", type: "choice", choice: source, confidence: 0.97 },
            ],
        });
    });
    const history = [
        { ...applicationHistory(profile)[0]!, organization: "Example Labs", start: "2020-01", end: "2024-01" },
    ];
    async function resolve(label: string) {
        const input = { ...field, label };
        const result = await matchFields(client, [input]);
        return suggestField(
            { ...input, decision: result.decisions?.test },
            result.matches.test,
            undefined,
            {},
            [],
            undefined,
            {},
            history,
        );
    }
    assert.equal((await resolve("Total years of professional experience")).value, "4");
    category = "fact";
    assert.equal((await resolve("How many years of Java?")).value, "");
    category = "currentCompany";
    source = "verified_experience";
    history[0]!.end = "present";
    assert.equal((await resolve("Who employs you now?")).value, "Example Labs");
    source = "ask_user";
    assert.equal((await resolve("Who employs you now?")).value, "");
    source = "sol_generation";
    category = "question";
    assert.equal((await resolve("Why do you want to join Figma?")).policy.showDraft, true);
});

test("automatic memory prefers reusable answers without broadening restricted or existing scopes", () => {
    const job = { id: "job", employer: "Example", location: "New York" };
    const decide = (label: string, match?: Parameters<typeof fieldPolicy>[1], context = job) => {
        const input = { ...field, label };
        return automaticMemory(input, fieldPolicy(input, match), "Example", context);
    };
    assert.equal(decide("LinkedIn URL"), "linkedIn");
    assert.equal(decide("Notice period in days?", "ask"), "shared");
    assert.equal(decide("Number of implementations?", "fact"), "shared");
    assert.equal(decide("Can you commute to our office?", "companyPreference"), "company");
    assert.equal(decide("Can you commute to our office?", "companyPreference", { ...job, location: "" }), "job");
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
    const input = { ...field, label: "Can you commute to our office?", help: "Three days per week" };
    const condition = answerCondition(input, job);
    const shared = { id: "shared", review: false, question: input.label, answer: "No", condition };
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
    assert.equal(memoryAdvice(input, "companyPreference").scope, "company");
    assert.equal(fieldPolicy(input).canSave("company", "Yes", "job", { employer: "Unknown" }), false);
});

test("expired dates and disputed answers prompt again without falling through to an automatic value", () => {
    const input = { ...field, label: "Notice period" };
    const item = { id: "a", review: false, question: input.label, answer: "Yes", updated: 1 };
    const result = suggestField(input, undefined, undefined, {}, [item], undefined, { noticePeriod: "Tomorrow" });
    assert.equal(result.value, "");
    assert.equal(result.issue, "expired");
    assert.equal(semanticCandidate(item), false);
    assert.equal(result.policy.canBatch("Yes", item, undefined, true), false);
    assert.equal(
        memoryIssue({ ...item, updated: Date.now(), question: "Start date", answer: "2000-01-01" }),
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
    assert.equal(read("Location (City)").value, "Chicago, Illinois, United States");
    const work = { ...field, label: "From where do you intend to work?" };
    assert.equal(read(work.label).value, "Seattle");
    assert.ok(read(work.label).policy.canSave("job", "Boston", "job1"));
    const saved = { id: "id", jobId: "job1", question: work.label, answer: "Boston", review: false };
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

test("a named jurisdiction is local to one question and a retry compares only the public rule", async (t) => {
    const job = {
        id: "job",
        employer: "Example",
        location: "",
        report: { title: "Engineer" },
        description: "",
    } as Application;
    const fields = [
        "Are you legally authorized to work in the United States of America?",
        "Are you authorized to work in Canada or the US?",
        "Are you authorized to work here?",
        "Have you ever worked for Example as an employee or a contractor/consultant?",
    ].map((label, i) => ({ ...field, label, id: String(i) }));
    let requests = 0;
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        requests++;
        if (requests === 1) {
            return Response.json({
                answers: [
                    { type: "choice", name: "country", choice: "unclear", confidence: 1 },
                    ...fields.map((_, i) => ({ name: "q" + i, type: "predicate", probability: i === 3 ? 0.39 : 0.99 })),
                ],
            });
        }
        assert.deepEqual(
            body.questions.map((q: { name: string }) => q.name),
            ["p0"],
        );
        assert.doesNotMatch(body.input, /PrivateAlias|Yes|No/);
        assert.match(body.input, /contractor/);
        return Response.json({ answers: [{ name: "p0", type: "predicate", probability: 0.99 }] });
    });
    const result = await runAssistant(
        client,
        { action: "match", jobId: job.id, ids: fields.map((f) => f.id) },
        {
            job,
            readJob: async () => null,
            inspectFields: async () => ({ fields, add: [] }),
            preferences: () => ({
                employment: [
                    {
                        company: "Example",
                        aliases: "PrivateAlias",
                        current: "No",
                        previous: "No",
                        agency: "",
                        contractorIncluded: "Yes",
                    },
                ],
            }),
        },
        () => profile,
    );
    assert.ok(result.kind === "matches");
    assert.equal(requests, 2);
    assert.deepEqual(
        fields.map((f) => result.decisions?.[f.id]!.context?.country),
        ["United States", undefined, undefined, undefined],
    );
    assert.equal(result.decisions?.["3"]!.context?.rechecked, true);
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

test("sensitive fields require individual confirmation and declarations stay manual", async () => {
    let label = "Expected salary";
    let writes = 0;
    const tools = {
        inspectFields: async () => ({ fields: [{ ...field, label }], add: [] }),
        readJob: async () => null,
        fillField: async () => {
            writes++;
            return true;
        },
    };
    const fill = (confirmed?: true) =>
        runAssistant(client, { action: "fill", id: field.id, value: "reviewed", confirmed }, tools, () => profile);
    await assert.rejects(fill(), AssistantError);
    assert.equal((await fill(true)).kind, "filled");
    for (label of ["I certify my work authorization", "Voluntary self-identification", "Gender", "Passport number"]) {
        await assert.rejects(fill(true), AssistantError);
    }
    assert.equal(writes, 1);
});

test("a known Workday channel resolves locally and duplicate channels never go to a tie breaker", async (t) => {
    const remote = t.mock.method(globalThis, "fetch", async () => {
        throw new Error("unexpected model call");
    });
    const text = "Job advertisement - LinkedIn";
    const menu = {
        ...field,
        kind: "select",
        label: "How did you hear about us?",
        custom: true,
        options: [{ text, value: "channel-1" }],
    };
    const resolve = () =>
        runAssistant(
            client,
            { action: "option", id: menu.id, preferred: "LinkedIn" },
            { inspectFields: async () => ({ fields: [menu], add: [] }), readJob: async () => null },
            () => profile,
        );
    assert.deepEqual(await resolve(), { kind: "categories", choices: { LinkedIn: text } });
    menu.options.push({ text: "LinkedIn", value: "channel-2" });
    assert.deepEqual(await resolve(), { kind: "categories", choices: {} });
    assert.equal(remote.mock.callCount(), 0);
});

test("menu recovery hides identifying tokens and exposes only locally admissible actions", async (t) => {
    const school = { ...field, label: "School", kind: "select", control: "combobox" as const, custom: true };
    const value = "University of Illinois Urbana-Champaign";
    const match = "University of Illinois at Urbana-Champaign";
    const other = "University of Illinois Chicago";
    const sample = { labels: [other, match], searchable: true };
    const resolve = menuRecovery(school, value, sample);
    assert.ok(resolve);
    let choice = "select_option",
        confidence = 0.99;
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /Illinois|Chicago|Urbana|Champaign|UIUC/i);
        return Response.json({ answers: [{ type: "choice", name: "recovery", choice, confidence }] });
    });
    const events: UsageEvent[] = [];
    const measured = { ...client, record: (event: UsageEvent) => events.push(event) };
    assert.deepEqual(await resolve(measured), { action: "select_option", index: 1 });
    confidence = 0.84;
    assert.deepEqual(await resolve(measured), { action: "request_review" });
    assert.deepEqual(events[1]?.decisions, [
        { slot: "recovery", fieldIds: [field.id], choice: "select_option", confidence: 0.84, reason: "low_confidence" },
    ]);
    confidence = 1;
    const incomplete = menuRecovery(school, value, { labels: [other], searchable: true });
    assert.ok(incomplete);
    assert.deepEqual(await incomplete(client), { action: "request_review" });
    choice = "search_campus";
    assert.deepEqual(await incomplete(measured), { action: "refine_search", query: "Urbana Champaign" });
    choice = "wait";
    assert.deepEqual(await incomplete(client), { action: "wait" });
    choice = "submit";
    assert.deepEqual(await resolve(measured), { action: "request_review" });
    assert.equal(events.at(-1)?.decisions?.[0]?.reason, "not_offered");
    assert.doesNotMatch(JSON.stringify(events), /Illinois|Chicago|Urbana|Champaign|submit/i);
    assert.equal(menuRecovery(school, value, { labels: [match, match], searchable: true }), undefined);
    assert.equal(menuRecovery(school, value, { labels: [other], searchable: true, moreQueries: true }), undefined);
    assert.equal(menuRecovery({ ...school, group: "Consent" }, value, sample), undefined);
    assert.equal(menuRecovery({ ...school, questionnaire: true }, value, sample), undefined);
});

test("public choice matching keeps only unique high-confidence categories", async (t) => {
    const menu = {
        ...field,
        label: "How did you hear about us?",
        kind: "select",
        options: ["LinkedIn Jobs", "Career site"].map((text) => ({ text, value: text })),
    };
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        assert.doesNotMatch(String(init.body), /private note|candidate preference/);
        return Response.json({
            answers: [
                { name: "c0", type: "choice", confidence: 0.98, choice: "o0" },
                { name: "c3", type: "choice", confidence: 0.73, choice: "o1" },
            ],
        });
    });
    const result = await runAssistant(
        client,
        { action: "option", id: menu.id },
        {
            inspectFields: async () => ({ fields: [menu], add: [] }),
            readJob: async () => null,
        },
        () => profile,
    );
    assert.deepEqual(result, { kind: "categories", choices: { LinkedIn: "LinkedIn Jobs" } });
});

test("a dropdown can only suggest displayed options backed by accepted tags", async (t) => {
    const menu = {
        ...field,
        kind: "select",
        label: "Which database have you used?",
        options: [
            { text: "Unknown product", value: "1" },
            { text: "Redis DB", value: "2" },
        ],
    };
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        if (String(url).endsWith("/responses")) {
            assert.doesNotMatch(String(init.body), /Unknown product|private note|Unverified claim/);
            return toolResponse("review_option", { accept: true });
        }
        const body = JSON.parse(String(init.body));
        assert.deepEqual(body.questions[0].choices, [{ value: "skip" }, { value: "t0", description: "Redis" }]);
        return Response.json({ answers: [{ name: "skill", type: "choice", choice: "t0", confidence: 0.99 }] });
    });
    assert.deepEqual(await matchOption(client, profile, menu), { kind: "option", value: "Redis DB" });
    await assert.rejects(matchOption(client, { ...profile, facts: [profile.facts[1]!] }, menu), AssistantError);
});

test("Sol gets only ranked confirmed evidence and drafts cannot cite unknown sources or unsupported metrics", async (t) => {
    const usage = openUsageStore(":memory:");
    t.after(usage.close);
    let answer = { text: "I implemented Redis caching.", sources: ["bullet"] };
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.doesNotMatch(String(init.body), /private note|Unverified claim/);
        if (url.endsWith("/decisions")) {
            assert.equal(body.model, "gpt-6-luna");
            return Response.json({
                usage: {
                    input_tokens: 100,
                    output_tokens: 0,
                    input_tokens_details: { cached_tokens: 20, cache_write_tokens: 40 },
                },
                answers: [{ type: "predicate", name: "b0", probability: 0.97 }],
            });
        }
        assert.equal(url, "https://api.openai.com/v1/responses");
        assert.equal(body.model, "gpt-6.2-sol");
        assert.equal(body.reasoning.effort, "medium");
        assert.equal(body.store, false);
        assert.equal(body.stream, true);
        assert.match(JSON.stringify(body), /user preference/);
        const prompt = body.input.find((message: { role: string }) => message.role === "user");
        assert.equal(JSON.parse(prompt.content[0].text).evidence[0].starred, true);
        assert.equal(body.tools[0].name, "draft_answer");
        assert.equal(body.tools[0].strict, true);
        return toolResponse("draft_answer", answer);
    });
    const events: UsageEvent[] = [];
    const draft = () =>
        writeWithEvidence(
            {
                ...client,
                record: (e) => {
                    events.push(e);
                    usage.record(e);
                },
            },
            { ...profile, facts: [{ ...fact, starred: true }, profile.facts[1]!] },
            "draft",
            "Describe a project.",
        );
    const result = await draft();
    assert.ok(result.kind === "answer");
    assert.equal(events[0]!.agent, "resume");
    assert.equal(events[0]!.taskId, events[1]!.taskId);
    const [luna, sol] = usage.summary(0);
    assert.ok(luna && sol);
    assert.equal(luna.feature, "draft");
    assert.equal(luna.requests, 1);
    assert.equal(luna.cost, 9.2e-6);
    assert.equal(sol.feature, "draft");
    assert.equal(sol.requests, 1);
    assert.equal(sol.output, 50);
    assert.equal(sol.reasoning, 30);
    assert.equal(sol.cost, 0.0009);
    assert.equal(usage.summary(Date.now() + 1000).length, 0);
    assert.equal(result.sources[0]!.statement, fact.statement);
    answer = { ...answer, sources: ["pending"] };
    await assert.rejects(draft(), AssistantError);
    answer = { text: "Improved performance by 70%.", sources: ["bullet"] };
    await assert.rejects(draft(), AssistantError);
});

test("usage excludes local matches and distinguishes missing counts, failed and cancelled requests", async (t) => {
    const usage = openUsageStore(":memory:");
    t.after(usage.close);
    const controller = new AbortController();
    const api = { ...client, record: usage.record, signal: controller.signal };
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ answers: [] }));
    await matchFields(api, [{ ...field, autocomplete: "email" }]);
    assert.equal(usage.summary(0).length, 0);
    await matchFields(api, [field]);
    fetch.mock.mockImplementationOnce(async () => new Response("", { status: 429 }));
    await assert.rejects(matchFields(api, [field]), /usage limit/);
    fetch.mock.mockImplementationOnce(async () => {
        controller.abort();
        throw controller.signal.reason;
    });
    await assert.rejects(matchFields(api, [field]), AssistantError);
    const [row] = usage.summary(0);
    assert.ok(row);
    assert.equal(row.requests, 3);
    assert.equal(row.failed, 1);
    assert.equal(row.cancelled, 1);
    assert.equal(row.measured, 0);
    assert.equal(row.input, null);
    assert.equal(row.cost, null);
});

test("resume tool accepts only cited preview text and cannot dispatch a different action", async (t) => {
    const file = "private-resume.pdf";
    const pages = [role.title + " at " + role.organization, fact.statement];
    const data = {
        contacts: [{ field: "email", value: "invented@example.com", page: 1 }],
        skills: [],
        experiences: [
            {
                page: 1,
                quote: pages[0],
                fields: { kind: "work", ...role },
                bullets: [
                    { page: 1, statement: pages[1], tags: [] },
                    { page: 2, statement: pages[1], tags: [] },
                ],
            },
        ],
    };
    let name = "propose_profile_change";
    const events: UsageEvent[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.equal(body.store, false);
        assert.equal(body.tools.length, 1);
        assert.equal(body.tools[0].name, "propose_profile_change");
        assert.equal(body.tools[0].strict, true);
        assert.deepEqual(
            JSON.parse(body.input),
            pages.map((text, i) => ({ page: i + 1, text })),
        );
        assert.ok(!String(init.body).includes(file));
        return Response.json({
            status: "completed",
            output: [{ type: "function_call", name, arguments: JSON.stringify(data) }],
        });
    });
    const run = () => extractResume({ ...client, record: (e) => events.push(e) }, { file, pages });
    const draft = await run();
    assert.equal(draft.id, events[0]!.taskId);
    assert.equal(events[0]!.agent, "discovery");
    assert.equal(draft.skipped, 2);
    assert.deepEqual(draft.contacts, []);
    assert.deepEqual(draft.experiences[0]!.bullets, [data.experiences[0]!.bullets[1]]);
    name = "save_profile";
    await assert.rejects(run(), /unexpected action/);
    assert.notEqual(events[0]!.taskId, events[1]!.taskId);
});

test("profile chat searches by employer and bullet and only proposes changes to retrieved records", async (t) => {
    const experienceId = crypto.randomUUID();
    const factId = crypto.randomUUID();
    const tagId = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const current: CareerProfile = {
        revision: 1,
        experiences: [
            { ...profile.experiences[0]!, id: experienceId, location: "Hidden" },
            { ...profile.experiences[0]!, id: crypto.randomUUID(), organization: "Other" },
        ],
        facts: [
            {
                ...fact,
                id: factId,
                experienceId,
                tags: [{ ...fact.tags[0]!, tagId }],
                confirmedAt: timestamp,
                createdAt: timestamp,
                updatedAt: timestamp,
            },
            {
                ...profile.facts[1]!,
                id: crypto.randomUUID(),
                experienceId,
                tags: [],
                createdAt: timestamp,
                updatedAt: timestamp,
            },
            {
                ...profile.facts[1]!,
                id: crypto.randomUUID(),
                experienceId,
                statement: "Redis rejected text",
                tags: [],
                status: "rejected",
                createdAt: timestamp,
                updatedAt: timestamp,
            },
        ],
        tags: [{ ...profile.tags[0]!, id: tagId }],
    };
    const input = { revision: 1, message: "Shorten my cache bullet", history: [] };
    const requests: string[] = [];
    let target = { entry: 1, bullet: 1, statement: "Cached with Redis." };
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        requests.push(String(init.body));
        if (requests.length === 1) {
            return toolResponse("search_profile", { terms: ["engineer"], entry: 0, offset: 0 });
        }
        if (requests.length === 2) {
            return toolResponse("search_profile", { terms: ["REDIS"], entry: 1, offset: 0 });
        }
        return toolResponse("reply_to_profile_chat", { reply: "Review the change.", entries: [], bullets: [target] });
    });
    await assert.rejects(chatWithProfile(client, current, { ...input, revision: 0 }), AssistantError);
    assert.equal(requests.length, 0);
    const run = () => chatWithProfile(client, current, input);
    const result = await run();
    assert.ok(result.ok && result.changes.length === 1 && result.changes[0]!.action === "editFact");
    assert.doesNotMatch(requests[0]!, /Example|Implemented Redis caching/);
    assert.match(requests[1]!, /Example/);
    assert.doesNotMatch(requests[1]!, /Implemented Redis caching/);
    assert.match(requests[2]!, /Implemented Redis caching/);
    for (const body of requests) {
        assert.doesNotMatch(body, /Hidden|private note|Unverified claim|Redis DB|Redis rejected text/);
        for (const id of [experienceId, factId, tagId]) {
            assert.ok(!body.includes(id));
        }
    }
    const updated = applyChange(current, result.changes[0]).facts[0]!;
    assert.equal(updated.statement, "Cached with Redis.");
    assert.equal(updated.status, "unconfirmed");
    assert.deepEqual(updated.source, fact.source);
    assert.deepEqual(updated.tags, current.facts[0]!.tags);
    requests.length = 0;
    target = { ...target, entry: 2 };
    await assert.rejects(run(), /Could not verify/);
    requests.length = 0;
    target = { ...target, entry: 1, bullet: 2 };
    await assert.rejects(run(), /Could not verify/);
});

test("profile chat does not expose unrelated records or accept guessed edits after an empty search", async (t) => {
    const requests: string[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        requests.push(String(init.body));
        return requests.length === 1
            ? toolResponse("search_profile", { terms: ["Kubernetes"], entry: 0, offset: 0 })
            : toolResponse("reply_to_profile_chat", {
                  reply: "Try this.",
                  entries: [],
                  bullets: [{ entry: 1, bullet: 1, statement: "Invalid edit" }],
              });
    });
    const input = { revision: 1, message: "Shorten my bullet", history: [] };
    await assert.rejects(chatWithProfile(client, profile, input), /Could not verify/);
    assert.equal(requests.length, 2);
    assert.doesNotMatch(requests.join(""), /Implemented Redis caching|Example|Unverified claim/);
});

test("whole-profile review reads beyond the first page and rejects repeated edit targets", async (t) => {
    const id = crypto.randomUUID();
    const current: CareerProfile = {
        ...profile,
        experiences: [{ ...profile.experiences[0]!, id, location: "Private location" }],
        facts: Array.from({ length: 24 }, (_, i) => ({
            ...fact,
            id: crypto.randomUUID(),
            experienceId: id,
            statement: "Point " + i + " " + "a".repeat(1400),
        })),
    };
    const requests: string[] = [];
    const bullets = [
        { entry: 1, bullet: 1, statement: "Shorter first point" },
        { entry: 1, bullet: 24, statement: "Shorter final point" },
    ];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        requests.push(String(init.body));
        if (requests.length < 3) {
            return toolResponse("review_profile", {});
        }
        return toolResponse("reply_to_profile_chat", {
            reply: "Check the revisions.",
            bullets,
            entries: [{ ...role, entry: 1, kind: "work", summary: "Improved summary" }],
        });
    });
    const run = () =>
        chatWithProfile(client, current, { revision: 1, message: "Optimize my whole profile", history: [] });
    const result = await run();
    assert.ok(result.ok);
    assert.deepEqual(result.reviewed, { entries: 1, totalEntries: 1, bullets: 24, totalBullets: 24 });
    assert.doesNotMatch(requests[1]!, /Point 23/);
    assert.match(requests[2]!, /Point 23/);
    assert.doesNotMatch(requests.join(""), /private note|Private location|Redis DB/);
    assert.deepEqual(
        result.changes.map((change) => "id" in change && change.id),
        [id, current.facts[0]!.id, current.facts[23]!.id],
    );
    assert.ok(
        result.changes[0]!.action === "editExperience" && result.changes[0].fields.location === "Private location",
    );
    requests.length = 0;
    bullets[1]!.bullet = 1;
    await assert.rejects(run(), /Could not verify/);
});
