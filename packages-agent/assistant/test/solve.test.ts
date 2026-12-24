/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Solve Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { automaticMemory, fieldPolicy, answerCondition, type Field } from "@get-hired/career-application";
import type { SavedAnswer } from "@get-hired/career-profile/answers";
import { applicationMemory } from "../src/application/memory.ts";
import { formSession } from "../src/application/solve.ts";

const choice: Field = {
    id: "q",
    label: "Have you built reporting software?",
    kind: "select",
    control: "radio",
    options: ["Yes", "No"].map((text) => ({ text, value: text })),
    autocomplete: "",
};
const profile = {
    revision: 1,
    tags: [],
    experiences: [
        {
            id: "role",
            title: "Engineer",
            kind: "work" as const,
            organization: "Example",
            start: "2021-01",
            end: "present",
        },
    ],
    facts: [
        {
            id: "source",
            experienceId: "role",
            statement: "Built reporting software.",
            tags: [],
            source: { type: "personal" as const, reference: "private note" },
            status: "confirmed" as const,
            confirmedAt: "2026-01-01T00:00:00Z",
            createdAt: "",
            updatedAt: "",
        },
    ],
};

test("Sol can only use disclosed evidence on live fields and cannot replay an uncertain choice", async () => {
    const writes: string[] = [];
    const fields = [
        choice,
        { ...choice, id: "pay", label: "Salary expectations" },
        { ...choice, id: "changed" },
        { ...choice, id: "manual", siteOnly: true },
    ];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            order: fields.map((f) => f.id),
            fields,
            profile,
            job: undefined,
            details: { email: "private@example.org" },
            context: "",
            async inspect() {
                return [choice];
            },
            async write(f, value) {
                writes.push(f.id + value);
                return false;
            },
        },
    );
    assert.deepEqual(
        session.fields.map((f) => f.id),
        ["q", "changed"],
    );
    assert.deepEqual(session.keys, []);
    const answer = { field: 0, source: "experience" as const, detail: "", value: "Yes", evidence: [0] };
    await session.apply({ answers: [answer] });
    assert.deepEqual(writes, []);
    assert.doesNotMatch(JSON.stringify(session.search("")), /private note|private@example/);
    await session.apply({
        answers: [
            { ...answer, evidence: [1] },
            { ...answer, value: "No" },
        ],
    });
    assert.deepEqual(writes, []);
    await session.apply({ answers: [answer, { ...answer, field: 1 }] });
    await session.apply({ answers: [answer] });
    assert.deepEqual(writes, ["qYes"]);
    assert.deepEqual(session.receipt.verified, []);
    assert.deepEqual(session.receipt.missing, ["changed"]);
});

test("a local range must be unique and the model cannot override its stored value", async () => {
    const writes: string[] = [];
    const fields = ["a", "b"].map((id, i) => ({
        ...choice,
        id,
        label: "Total professional experience",
        options: ["1-3 years", i ? "3-5 years" : "4-5 years"].map((text) => ({ text, value: text })),
    }));
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            order: fields.map((f) => f.id),
            fields,
            profile,
            job: undefined,
            details: { yearsExperience: "3" },
            context: "",
            async inspect() {
                return fields;
            },
            async write(f, value) {
                writes.push(f.id + value);
                return true;
            },
        },
    );
    await session.apply({
        answers: [0, 1].map((field) => ({
            field,
            source: "detail",
            detail: "yearsExperience",
            value: "4-5 years",
            evidence: [],
        })),
    });
    assert.deepEqual(writes, ["a1-3 years"]);
});

test("a follow-up must respect the live selection even after a successful Yes write", async () => {
    const follow: Field = {
        id: "why",
        label: "If so, describe your experience",
        kind: "textarea",
        options: [],
        autocomplete: "",
    };
    const fields = [choice, follow];
    let affirmative = false;
    const writes: string[] = [];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            order: fields.map((f) => f.id),
            fields,
            profile,
            details: {},
            context: "",
            job: { title: "Engineer", employer: "Example", description: "Build reporting tools." },
            async inspect() {
                return writes.length ? [{ ...follow, prerequisite: { question: choice.label, affirmative } }] : fields;
            },
            async write(f) {
                writes.push(f.id);
                return true;
            },
        },
    );
    session.search("");
    const detail = {
        field: 1,
        source: "narrative" as const,
        detail: "",
        value: "I built reporting software.",
        evidence: [0],
    };
    await session.apply({ answers: [detail] });
    assert.deepEqual(writes, []);
    await session.apply({ answers: [{ ...detail, field: 0, source: "experience", value: "Yes" }, detail] });
    assert.deepEqual(writes, ["q"]);
    affirmative = true;
    await session.apply({ answers: [detail] });
    assert.deepEqual(writes, ["q", "why"]);
});

test("memory grants hide values and respect live overrides, disabled reuse and replacement", () => {
    const f: Field = { id: "school", kind: "text", label: "Name of institution", options: [], autocomplete: "" };
    const entry: SavedAnswer = {
        id: "private-id",
        question: f.label,
        answer: "Private University",
        review: false,
        updated: 1,
    };
    let rows = [entry];
    const memory = applicationMemory([f], { job: { id: "job", employer: "Example" }, read: () => rows, plan() {} });
    const query = { term: "", fields: [], offset: 0 };
    assert.equal(memory.resolve(f, "m0-0"), undefined);
    const results = memory.search(query).results;
    const handle = results[0]!.handle;
    assert.doesNotMatch(JSON.stringify(results), /private-id|Private University/);
    assert.equal(memory.resolve(f, handle), entry.answer);
    assert.equal(memory.resolve({ ...f, id: "other" }, handle), undefined);
    rows = [entry, { ...entry, id: "override", jobId: "job", proposed: "Conflict" }];
    assert.equal(memory.resolve(f, handle), undefined);
    assert.deepEqual(memory.search(query).results, []);
    rows = [{ ...entry, updated: 2, answer: "Changed" }];
    assert.equal(memory.resolve(f, handle), undefined);
    rows = [];
    assert.equal(memory.resolve(f, handle), undefined);
});

test("Sol retention cannot bypass a prerequisite, a job boundary or an existing scope", () => {
    const job = { id: "job", employer: "Example" };
    const retention = { scope: "shared" as const, lifetime: "always" as const };
    const f: Field = {
        id: "next",
        label: "If you did, which institution?",
        kind: "text",
        options: [],
        autocomplete: "",
        retention,
        prerequisite: { question: choice.label, affirmative: true },
    };
    const pending = { ...f, prerequisite: { question: choice.label, affirmative: false } };
    assert.equal(automaticMemory(pending, fieldPolicy(pending), "Example", job), undefined);
    assert.equal(automaticMemory(f, fieldPolicy(f), "Example", job), "job");
    const entry: SavedAnswer = {
        id: "answer",
        question: f.label,
        answer: "Example",
        review: false,
        jobId: job.id,
        condition: answerCondition(f, job, true),
    };
    const query = { fields: [], term: "", offset: 0 };
    const load = (id: string) => applicationMemory([pending], { job: { ...job, id }, read: () => [entry], plan() {} });
    const memory = load(job.id);
    const handle = memory.search(query).results[0]!.handle;
    assert.equal(memory.resolve(pending, handle), undefined);
    assert.equal(memory.resolve(f, handle), "Example");
    assert.equal(
        memory.resolve({ ...f, prerequisite: { question: "Different question", affirmative: true } }, handle),
        undefined,
    );
    assert.deepEqual(load("different").search(query).results, []);
    const stable = { ...choice, retention };
    assert.equal(automaticMemory(stable, fieldPolicy(stable), "Yes", job), "shared");
    assert.equal(
        automaticMemory({ ...stable, retention: { ...retention, scope: "skip" } }, fieldPolicy(stable), "Yes", job),
        undefined,
    );
});

test("a paraphrased memory can only use a returned shared answer with compatible units", () => {
    const f: Field = { id: "n", label: "Notice period in days?", kind: "number", autocomplete: "", options: [] };
    const entry: SavedAnswer = { id: "n1", question: "How many weeks of notice?", answer: "2", review: false };
    const memory = applicationMemory([f], {
        job: { id: "job", employer: "Example" },
        read: () => [
            entry,
            { ...entry, id: "n2", company: "example" },
            { ...entry, id: "n3", question: "Business days of notice?" },
            { ...entry, id: "n4", question: "Salary in weeks?", review: true },
        ],
        plan() {},
    });
    const { results } = memory.search({ fields: [0], term: "notice", offset: 0 });
    assert.equal(results.length, 1);
    assert.equal(memory.resolve(f, results[0]!.handle), "14");
});

test("search shares the first page across questions and keeps unrelated fields out of grants", async () => {
    const fields = [
        "Which programming language do you prefer?",
        "What is your favorite editor?",
        "Name of institution",
    ].map((label, i) => ({ id: String(i), kind: "text", label, options: [], autocomplete: "" }));
    const entries: SavedAnswer[] = Array.from({ length: 40 }, (_, i) => ({
        id: String(i),
        question: "Programming course " + i,
        answer: "Other",
        review: false,
    }));
    entries.push(
        { id: "a", question: "Preferred programming language", answer: "Python", review: false, updated: 1 },
        { id: "b", question: "Preferred editor", answer: "Vim", review: false, updated: 2 },
    );
    let reads = 0;
    const origins: string[] = [];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            fields,
            order: fields.map((f) => f.id),
            profile,
            details: {},
            job: undefined,
            context: "",
            memory: {
                job: undefined,
                plan() {},
                read() {
                    reads++;
                    return entries;
                },
                reused(_, origin) {
                    origins.push(origin.version);
                },
            },
            async inspect() {
                return fields;
            },
            async write(_, value) {
                return value === "Python";
            },
        },
    );
    fields.forEach((f, i) => session.describe(f, i));
    const { results } = session.memory.search({ fields: [], term: "", offset: 0 });
    assert.equal(reads, 2);
    assert.deepEqual(
        results.slice(0, 2).map((r) => r.question),
        ["Preferred programming language", "Preferred editor"],
    );
    assert.ok(!results.some((r) => r.field === 2));
    assert.doesNotMatch(JSON.stringify(session.memory.inspect(results[0]!.handle)), /Python/);
    await session.apply({
        answers: results
            .slice(0, 2)
            .map(({ field, handle }) => ({ field, source: "memory", detail: handle, evidence: [], value: "" })),
    });
    assert.deepEqual(origins, ["a:1"]);
});
