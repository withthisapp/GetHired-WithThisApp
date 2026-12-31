/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Review Test
 */

import { solPermissions, defaults } from "@get-hired/career-profile";
import assert from "node:assert/strict";
import { test } from "node:test";
import { quickAnswers } from "../src/application/quick-answers.ts";
import { measureAutofill, runBatch } from "../src/application/run-batch.ts";
import { autofill } from "../src/application/autofill.ts";
import { taskState } from "../src/application/session.ts";
import type { Scan } from "../src/application/state.ts";
import { fieldEdits } from "../src/application/field-edits.ts";
import type { ApplicationDraft } from "../src/application/state.ts";
import type { Materials } from "@get-hired/career-application";
import { chooseHistoryRow, reviewFields } from "../src/application/review.ts";
import { literalMeaning } from "@get-hired/career-profile/answers";
const origin = {
    source: "site" as const,
    meaning: literalMeaning("Question"),
    lifetime: "always" as const,
    updated: 1,
};

test("switching experience drops all previous row edits including hidden fields, preserving other rows", () => {
    const draft = { rows: { "work-1": 2 }, edits: { role: "old", employer: "old", school: "keep" } };
    const fields = ["role", "employer", "school"].map((id) => ({
        field: { id, label: id, kind: "text", options: [], autocomplete: "" },
        group: id === "school" ? "education-0" : "work-0",
    }));
    const patch = chooseHistoryRow(draft, fields, "work-0", 1);
    assert.deepEqual(patch, { rows: { "work-0": 1, "work-1": 2 }, edits: { school: "keep" } });
});

test("a generated draft defaults to use once and any edit revokes earlier replacement consent", () => {
    const draft: ApplicationDraft = {
        key: "page",
        remember: {},
        rows: {},
        matches: {},
        edits: {},
        memory: { answer: { replace: "prior", lifetime: "always" } },
    };
    const edit = () =>
        fieldEdits("answer", draft, (patch) => {
            Object.assign(draft, patch);
        });
    edit().setEdit("generated", true);
    assert.ok(Object.hasOwn(draft.remember, "answer"));
    assert.equal(draft.remember.answer, undefined);
    assert.equal(draft.memory.answer?.replace, undefined);
    assert.equal(draft.memory.answer?.lifetime, "always");
    edit().setRemember("job");
    edit().setOptions({ replace: "old answer" });
    assert.equal(draft.memory.answer?.replace, "old answer");
    edit().setEdit("revised");
    assert.equal(draft.remember.answer, "job");
    assert.equal(draft.memory.answer?.replace, undefined);
    edit().setEdit("");
    edit().setEdit("new draft", true);
    assert.ok(Object.hasOwn(draft.remember, "answer"));
    assert.equal(draft.remember.answer, undefined);
});

test("combined sponsorship memory offers a country choice without authorizing a write", () => {
    const draft: ApplicationDraft = { key: "", memory: {}, edits: {}, remember: {}, rows: {}, matches: {} };
    const job = { id: "job", location: "Remote within Canada or United States", employer: "Example" } as Materials;
    const review = (label: string, until?: string) =>
        reviewFields(
            {
                kind: "fields",
                step: "form",
                add: [],
                fields: [{ id: "visa", kind: "select", label, autocomplete: "", options: [], custom: true }],
                settings: solPermissions({ ...defaults, memory: "reuse" }),
            },
            draft,
            [],
            job,
            { eligibility: [{ country: "US", sponsorship: "Yes", authorized: "", until }] },
        );
    const combined = "Will you now or at any time in the future require visa sponsorship?";
    assert.deepEqual(review(combined).questions[0]?.choices, [{ label: "United States · Yes", value: "Yes" }]);
    assert.deepEqual(review(combined).values, []);
    assert.deepEqual(review(combined, "2020-01-01").questions[0]?.choices, []);
    assert.deepEqual(review("Will you require visa sponsorship in the future?").questions[0]?.choices, []);
});

test("quick answers and the panel agree on retention, including skip and use once", () => {
    const draft: ApplicationDraft = { key: "", matches: {}, edits: {}, remember: {}, memory: {}, rows: {} };
    for (const scope of ["skip", "job", "company", "shared"] as const) {
        const scan: Scan = {
            kind: "fields",
            add: [],
            settings: solPermissions({ ...defaults, memory: "learn" }),
            memoryJob: { id: "job", employer: "Example" },
            fields: [
                {
                    id: "q",
                    kind: "text",
                    label: "Preferred tool",
                    options: [],
                    autocomplete: "",
                    retention: { scope, lifetime: "90" },
                },
            ],
        };
        const quick = quickAnswers(scan, { draft, answers: { items: [] }, details: {} }, undefined, {});
        const expected = scope === "skip" ? undefined : scope;
        const editor = quick.question("q")?.editor;
        assert.ok(editor);
        assert.equal(editor.remember, expected);
        const panel = reviewFields(scan, { ...draft, edits: { q: "Vim" } }, [], undefined, {}).prepared[0]!;
        assert.equal(panel.plan.save.remember, expected);
        if (expected === "job") {
            assert.equal(panel.plan.save.jobId, "job");
        }
        for (const remember of [false, true]) {
            const prepared = quick.prepare([{ key: "key", value: "Vim", remember }], new Map([["key", "q"]]));
            if (remember && scope === "skip") {
                assert.equal(prepared, undefined);
                continue;
            }
            assert.ok(prepared);
            assert.equal(prepared.length, 1);
            const { field, plan, value } = prepared[0]!;
            assert.equal(field.id, "q");
            assert.equal(value, "Vim");
            assert.equal(plan.blocked, false);
            assert.equal(plan.save.remember, remember ? scope : undefined);
        }
    }
});

test("an approved manual match shown in preview is dispatched exactly once without another model request", async () => {
    const draft: ApplicationDraft = {
        key: "",
        matches: { q: { answerId: "source" } },
        edits: {},
        remember: {},
        memory: {},
        rows: {},
    };
    const answers = [
        {
            id: "source",
            question: "Preferred programming language",
            answer: "Python",
            ...origin,
            review: false,
            updated: 1,
        },
    ];
    const scan: Scan = {
        kind: "fields",
        add: [],
        token: "scan",
        settings: solPermissions({ ...defaults, memory: "reuse" }),
        fields: [
            {
                id: "q",
                label: "Which programming language do you prefer?",
                kind: "text",
                options: [],
                autocomplete: "",
                decision: { confidence: 0.99, scope: "shared", source: "saved_answer" },
            },
        ],
    };
    const preview = reviewFields(scan, draft, answers, undefined, {}).values;
    assert.equal(preview.length, 1);
    const requests: string[] = [];
    await autofill(
        { fields: scan.fields, row: undefined, upload: undefined, letter: undefined },
        {
            scan,
            tasks: taskState(),
            draft,
            answers,
            details: {},
            application: { accept() {} },
            update() {},
            plan: { kind: "plan", action: "fill_fields", answer: true, attach: false, prepare: false },
            async request(request) {
                requests.push(request.action);
                assert.ok(request.action === "batch");
                assert.deepEqual(request.values, preview);
                return { kind: "batch", attempted: ["q"], verified: ["q"], missing: [], untouched: [] };
            },
        },
    );
    assert.deepEqual(requests, ["batch"]);
});

test("execute only the operation selected from the current scan before observing again", async () => {
    const scan: Scan = {
        kind: "fields",
        token: "scan",
        add: [{ id: "add", section: "work", count: 0 }],
        fields: [{ id: "email", label: "Email", kind: "text", options: [], autocomplete: "email" }],
    };
    for (const tool of ["history", "resume"] as const) {
        const tasks = taskState();
        const calls: string[] = [];
        const result = await runBatch(
            {
                row: { key: "row", button: scan.add[0]!, count: 1 },
                fields: scan.fields,
                upload: undefined,
                letter: undefined,
            },
            {
                scan,
                tasks,
                answers: [],
                details: { email: "someone@example.org" },
                update() {},
                application: { accept() {} },
                draft: { key: "", rows: {}, matches: {}, edits: {}, memory: {}, remember: {} },
            },
            {
                jobId: undefined,
                signal: new AbortController().signal,
                report() {},
                log() {},
                async begin() {
                    calls.push("begin");
                },
                async run(input) {
                    calls.push(input.action);
                    if (input.action === "plan") {
                        assert.deepEqual(input.tools, ["questions", "history"]);
                        return {
                            kind: "plan",
                            action: "fill_fields",
                            tool,
                            answer: false,
                            attach: false,
                            prepare: false,
                        };
                    }
                    assert.equal(input.action, "add");
                    return { kind: "progress", count: 1 };
                },
            },
        );
        assert.equal(result.paused, tool === "resume");
        assert.deepEqual(calls, tool === "history" ? ["plan", "begin", "add"] : ["plan"]);
        assert.equal(tasks.outcomes.get("row"), tool === "history" ? "verified" : undefined);
    }
});

test("only dispatched batch fields count as attempts, including an unconfirmed write", async () => {
    const meter = measureAutofill({
        async run() {
            return {
                kind: "batch",
                attempted: ["confirmed", "unconfirmed"],
                verified: ["confirmed"],
                missing: ["gone"],
                untouched: ["paused"],
            };
        },
    });
    await meter.run({
        action: "batch",
        values: ["confirmed", "unconfirmed", "skipped", "gone", "paused"].map((id) => ({ id, value: "answer" })),
    });
    const { attempts, verified } = meter.snapshot();
    assert.deepEqual({ attempts, verified }, { attempts: 2, verified: 1 });
});

test("a failed batch retains writes dispatched before the error", async () => {
    const meter = measureAutofill({
        async run() {
            return { kind: "error", message: "Profile changed.", batch: { attempted: ["a", "b"], verified: ["a"] } };
        },
    });
    await meter.run({ action: "batch", values: ["a", "b", "c"].map((id) => ({ id, value: "answer" })) });
    const { attempts, verified } = meter.snapshot();
    assert.deepEqual({ attempts, verified }, { attempts: 2, verified: 1 });
});
