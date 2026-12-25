/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Solve Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
    automaticMemory,
    contextKind,
    fieldPolicy,
    answerCondition,
    memoryTarget,
    type Field,
} from "@get-hired/career-application";
import type { ApplicationFact } from "@get-hired/career-profile/answers";
import { applicationMemory } from "../src/application/memory.ts";
import { formSession } from "../src/application/solve.ts";
import { literalMeaning, memoryVersion } from "@get-hired/career-profile/answers";
const browse = { queries: [], roles: [], ids: [], offset: 0 };
const origin = {
    source: "site" as const,
    meaning: literalMeaning("Question"),
    lifetime: "always" as const,
    updated: 1,
};

function intent(
    field: number,
    purpose: "experience" | "narrative" | "detail" | "fact" | "applicant",
    evidence: number[] = [],
) {
    return {
        field,
        purpose,
        evidence,
        subject: "Question",
        context: "general" as const,
        expiresOnAnswerDate: false,
        qualifiers: [],
        equivalent: [],
        queries: [],
        detail: purpose === "detail" ? "yearsExperience" : "",
        remember: "job" as const,
        lifetime: "90" as const,
    };
}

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
        [intent(0, "experience", [0])],
    );
    assert.deepEqual(
        session.fields.map((f) => f.id),
        ["q", "changed"],
    );
    assert.deepEqual(session.keys, []);
    const answer = { field: 0, source: "experience" as const, detail: "", value: "Yes", evidence: [0] };
    await session.apply({ answers: [answer] });
    assert.deepEqual(writes, []);
    assert.doesNotMatch(JSON.stringify(session.search(browse)), /private note|private@example/);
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
    const fields = ["a", "b", "c"].map((id, i) => ({
        ...choice,
        id,
        label: "Total professional experience",
        ...(i === 2 && { help: "Only count full-time roles after graduation." }),
        options: ["1-3 years", i === 1 ? "3-5 years" : "4-5 years"].map((text) => ({ text, value: text })),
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
        [0, 1, 2].map((field) => intent(field, "detail")),
    );
    await session.apply({
        answers: [0, 1, 2].map((field) => ({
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
        prerequisite: { question: choice.label, affirmative: false },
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
        [intent(0, "experience", [0]), intent(1, "narrative", [0])],
    );
    session.search(browse);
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
    const entry: ApplicationFact = {
        id: "private-id",
        question: f.label,
        answer: "Private University",
        ...origin,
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
    const entry: ApplicationFact = {
        id: "answer",
        question: f.label,
        answer: "Example",
        ...origin,
        review: false,
        jobId: job.id,
        condition: answerCondition(f, job, true),
    };
    const query = { fields: [], term: "", offset: 0 };
    const load = (id: string) => applicationMemory([pending], { job: { ...job, id }, read: () => [entry], plan() {} });
    const memory = load(job.id);
    const handle = memory.search(query).results[0]!.handle;
    const inspected = memory.inspect(handle);
    assert.ok("conditional" in inspected);
    assert.equal(inspected.conditional, true);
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
    const entry: ApplicationFact = {
        id: "n1",
        question: "How many weeks of notice?",
        answer: "2",
        ...origin,
        review: false,
    };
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
    const entries: ApplicationFact[] = Array.from({ length: 40 }, (_, i) => ({
        id: String(i),
        question: "Programming course " + i,
        answer: "Other",
        ...origin,
        review: false,
    }));
    entries.push(
        { id: "a", question: "Preferred programming language", answer: "Python", ...origin, review: false, updated: 1 },
        { id: "b", question: "Preferred editor", answer: "Vim", ...origin, review: false, updated: 2 },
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
                reused(_, reference) {
                    origins.push(reference.version);
                },
            },
            async inspect() {
                return fields;
            },
            async write(_, value) {
                return value === "Python";
            },
        },
        fields.map((_, field) => intent(field, "fact")),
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

test("applicant-only fields accept an exact user answer through Sol, never evidence or a different question", async () => {
    const job = { id: "posting", employer: "Example", location: "Toronto" };
    const field: Field = {
        ...choice,
        label: "Are you authorized to work in Canada?",
        retention: { scope: "job", lifetime: "90" },
    };
    const target = memoryTarget(field, [], "job", job.id, job)!;
    const record: ApplicationFact = {
        id: "answer",
        question: field.label,
        jobId: job.id,
        answer: "No",
        ...origin,
        review: target.review,
        condition: target.condition,
        updated: Date.now(),
        lifetime: "90",
    };
    let records = [record];
    const memory = { job, read: () => records, plan() {} };
    const writes: string[] = [];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            fields: [field, { ...field, id: "signature", label: "I certify the above" }],
            order: [field.id],
            profile,
            job: undefined,
            details: {},
            context: "",
            memory,
            async inspect() {
                return [field];
            },
            async write(_f, value) {
                writes.push(value);
                return true;
            },
        },
        [intent(0, "applicant")],
    );
    assert.deepEqual(
        session.fields.map((f) => f.id),
        [field.id],
    );
    session.search(browse);
    const guess = { field: 0, source: "experience" as const, detail: "", value: "Yes", evidence: [0] };
    await session.apply({ answers: [guess] });
    assert.deepEqual(writes, []);
    const query = { term: "", offset: 0, fields: [] };
    const hit = session.memory.search(query).results[0]!;
    assert.ok(hit.exact);
    assert.equal(hit.scope, "job");
    const inspected = session.memory.inspect(hit.handle);
    assert.ok("conditional" in inspected);
    assert.equal(inspected.conditional, false);
    assert.equal(inspected.exactOption, true);
    assert.equal(hit.conditional, inspected.conditional);
    assert.equal(fieldPolicy(field).canBatch("No", record, undefined, true), false);
    assert.equal(session.memory.resolve({ ...field, help: "Only for permanent residents" }, hit.handle), undefined);
    assert.equal(session.memory.resolve({ ...field, options: field.options.slice(1) }, hit.handle), undefined);
    assert.equal(applicationMemory([field], { ...memory, job: { ...job, id: "other" } }).available, false);
    records = [{ ...record, review: true, condition: "" }];
    assert.equal(session.memory.resolve(field, hit.handle), undefined);
    assert.equal(applicationMemory([field], memory).available, false);
    records = [];
    assert.equal(session.memory.resolve(field, hit.handle), undefined);
    records = [record];
    await session.apply({ answers: [{ ...guess, source: "memory", detail: hit.handle }] });
    assert.deepEqual(writes, ["No"]);
    assert.deepEqual(session.receipt.reused, [field.id]);
});

test("neither spelling of an attendance commitment accepts a professional achievement", async () => {
    const fields = ["3", "three"].map((days, i) => ({
        ...choice,
        id: String(i),
        label: "Are you able to work in a hybrid role and come into a NYC office " + days + " days a week?",
    }));
    const calls: string[] = [];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            fields,
            order: fields.map((f) => f.id),
            profile,
            job: undefined,
            details: {},
            context: "",
            memory: { job: { id: "q", employer: "Example" }, read: () => [], plan() {} },
            async inspect() {
                return fields;
            },
            async write(f) {
                calls.push(f.id);
                return true;
            },
        },
        fields.map((_, i) => intent(i, "experience", [0])),
    );
    assert.equal(session.fields.length, 2);
    session.search(browse);
    await session.apply({
        answers: fields.map((_, field) => ({
            field,
            source: "experience" as const,
            detail: "",
            value: "Yes",
            evidence: [0],
        })),
    });
    assert.deepEqual(calls, []);
    assert.ok(fields.every((f) => !fieldPolicy(f).canBatch("Yes")));
    assert.deepEqual(fields.map(contextKind), ["office", "office"]);
});

test("a meaning-based query can reach an eligible fact without shared words", () => {
    const field: Field = { id: "edu", label: "University attended", kind: "text", options: [], autocomplete: "" };
    const item: ApplicationFact = {
        id: "one",
        question: "Which school did you attend?",
        answer: "Example University",
        ...origin,
        review: false,
    };
    const memory = applicationMemory([field], {
        job: undefined,
        read: () => [item, { ...item, id: "two", company: "another" }],
        plan() {},
    });
    const page = memory.search({ fields: [0], term: "", offset: 0 });
    assert.deepEqual(page.results, []);
    assert.deepEqual(page.otherQuestions, [item.question]);
    assert.equal(memory.resolve(field, "m0-0"), undefined);
    const hits = memory.search({ fields: [0], term: "school", offset: 0 }).results;
    assert.equal(hits.length, 1);
    assert.doesNotMatch(JSON.stringify(hits), /Example University/);
    assert.equal(memory.resolve(field, hits[0]!.handle), item.answer);
});

test("a writer cannot borrow another field's evidence or reuse authority on a changed question", async () => {
    const fields = [
        choice,
        { ...choice, id: "different", label: "Have you managed a clinic?" },
        { ...choice, id: "changed" },
        { ...choice, id: "unknown", label: "Can you be present at our daily briefing?" },
    ];
    const writes: string[] = [];
    const session = formSession(
        { key: "", signal: new AbortController().signal, record() {} },
        {
            fields,
            order: fields.map((f) => f.id),
            profile,
            details: {},
            job: undefined,
            context: "",
            memory: { job: { id: "job", employer: "Example" }, read: () => [], plan() {} },
            async inspect() {
                return fields.map((f) => (f.id === "changed" ? { ...f, help: "Only healthcare software" } : f));
            },
            async write(f) {
                writes.push(f.id);
                return true;
            },
        },
        [intent(0, "experience", [0]), intent(1, "experience"), intent(2, "experience", [0]), intent(3, "applicant")],
    );
    session.search(browse);
    await session.apply({
        answers: fields.map((_, field) => ({
            field,
            source: "experience" as const,
            detail: "",
            value: "Yes",
            evidence: [0],
        })),
    });
    assert.deepEqual(writes, ["q"]);
    assert.deepEqual(session.receipt.missing, ["changed"]);
});

test("a scoped paraphrase requires the selected version, the same job and unchanged conditions", () => {
    const job = { id: "one", employer: "Example", location: "Toronto" };
    const meaning: ApplicationFact["meaning"] = {
        purpose: "applicant",
        subject: "Office schedule",
        queries: ["attendance"],
        context: "location",
        expiresOnAnswerDate: false,
        qualifiers: [{ name: "days per week", value: "3" }],
    };
    const first: Field = {
        ...choice,
        label: "Can you come into the office 3 days a week?",
        meaning,
        retention: { scope: "job", lifetime: "90" },
    };
    const target = memoryTarget(first, [], "job", job.id, job)!;
    const item: ApplicationFact = {
        id: "stored",
        meaning,
        source: "site",
        answer: "Yes",
        review: false,
        jobId: job.id,
        question: first.label,
        updated: Date.now(),
        lifetime: "90",
        condition: target.condition,
    };
    const current: Field = { ...first, id: "new", label: "每周到办公室三天可以吗？" };
    const version = memoryVersion(item);
    const find = (f: Field, approved: string, binding = job) => {
        const memory = applicationMemory(
            [f],
            { job: binding, read: () => [item], plan() {} },
            new Map([[f.id, approved]]),
        );
        const hit = memory.search({ fields: [], term: "", offset: 0 }).results[0];
        return hit && memory.resolve(f, hit.handle);
    };
    assert.equal(find(current, version), "Yes");
    assert.equal(find(current, ""), undefined);
    assert.equal(find(current, version, { ...job, id: "second" }), undefined);
    assert.equal(find(current, version, { ...job, location: "Vancouver" }), undefined);
    assert.equal(
        find({ ...current, meaning: { ...meaning, qualifiers: [{ name: "days per week", value: "5" }] } }, version),
        undefined,
    );
    assert.equal(find({ ...current, options: current.options.slice().reverse() }, version), undefined);
});
