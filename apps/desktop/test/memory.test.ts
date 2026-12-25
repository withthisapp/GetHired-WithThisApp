/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Memory Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { memoryVersion, literalMeaning } from "@get-hired/career-profile/answers";
import { fieldPolicy, suggestField, type Field } from "@get-hired/career-application";
import { formMemory, learnSiteChanges, planSave } from "../src/main/application/memory.ts";

test("a replacement control retains the skip decision and edits target the original verified answer", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const memory = formMemory();
    const step = { step: "education" };
    const field: Field = {
        id: "old",
        label: "Which programming language do you prefer?",
        kind: "text",
        options: [],
        autocomplete: "",
    };
    function edit(value: string) {
        const input = { ...field, id: "replacement" };
        const origin = memory.restore(input, step, "job");
        return learnSiteChanges(store, [{ field: input, value, origin }]);
    }
    memory.plan(field, step, "job", { scope: "skip", lifetime: "30" });
    assert.equal(edit("Python").learned, 0);
    store.recordFact({
        question: "Preferred programming language",
        answer: "Python",
        review: false,
        source: "site",
        meaning: literalMeaning("Preferred programming language"),
        lifetime: "365",
    });
    const original = store.answers()[0]!;
    memory.reused(field, step, "job", { version: memoryVersion(original), answerId: original.id });
    assert.equal(edit("Rust").conflicts, 0);
    memory.plan(field, step, "job", { scope: "shared", lifetime: "365" });
    memory.reused(field, step, "job", { version: memoryVersion(original), answerId: original.id });
    assert.equal(edit("Rust").conflicts, 1);
    assert.deepEqual(
        store.answers().map((a) => [a.id, a.answer, a.proposed, a.lifetime]),
        [[original.id, "Python", "Rust", "365"]],
    );
    store.answers({ action: "remove", id: original.id, updated: store.answers()[0]!.updated });
    assert.equal(edit("Go").learned, 0);
    assert.equal(store.answers().length, 0);
});

test("job-only answers can use the verified posting before resume preparation and commit only after a write", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const posting = {
        id: "a".repeat(64),
        host: "example.org",
        title: "Engineer",
        employer: "Example",
        description: "Role",
    };
    const field: Field = { id: "q", kind: "text", label: "Preferred tool", options: [], autocomplete: "" };
    const request = { action: "fill", id: field.id, value: "Vim", jobId: posting.id, remember: "job" } as const;
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const skipped = { ...field, retention: { scope: "skip", lifetime: "always" } as const };
    learnSiteChanges(store, [{ field: skipped, value: request.value }], undefined, posting);
    assert.throws(() => planSave(store, field, undefined, request, "other", posting));
    const commit = planSave(store, field, undefined, request, undefined, posting);
    assert.ok(commit);
    assert.equal(store.posting(posting.id), undefined);
    assert.equal(store.answers().length, 0);
    store.savePreferences({ ...store.preferences(), memory: "reuse" });
    assert.throws(commit, /Learning is off/);
    assert.throws(() => planSave(store, field, undefined, request, undefined, posting), /Learning is off/);
    assert.equal(store.answers().length, 0);
    store.savePreferences({ ...store.preferences(), memory: "learn" });
    planSave(store, field, undefined, request, undefined, posting)?.();
    assert.equal(store.posting(posting.id)?.employer, posting.employer);
    assert.equal(store.answers()[0]?.jobId, posting.id);
});

test("a planned applicant answer is learned only after a real choice, scoped to the posting and subject to correction", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const job = {
        id: "a".repeat(64),
        host: "example.org",
        title: "Engineer",
        employer: "Example",
        description: "Role",
    };
    const field: Field = {
        id: "q",
        label: "Will you need employer sponsorship now or later?",
        kind: "select",
        control: "radio",
        options: ["Yes", "No"].map((text) => ({ text, value: text })),
        autocomplete: "",
    };
    const learn = (value: string) => learnSiteChanges(store, [{ field, value }], undefined, job);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    assert.equal(learn("No").learned, 0);
    field.retention = { scope: "skip", lifetime: "30" };
    assert.equal(learn("No").learned, 0);
    field.retention = { scope: "job", lifetime: "30" };
    store.savePreferences({ ...store.preferences(), memory: "reuse" });
    assert.equal(learn("No").learned, 0);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    assert.equal(learn("Unknown").learned, 0);
    assert.equal(learn("No").learned, 1);
    assert.equal(learn("Yes").conflicts, 1);
    assert.deepEqual(
        store.answers().map((a) => [a.jobId, a.answer, a.proposed, a.lifetime, a.review]),
        [[job.id, "No", "Yes", "30", false]],
    );
});

test("qualified experience stays out of the global total on read, learning and explicit save", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const total: Field = { id: "years", label: "Years of experience", kind: "number", autocomplete: "", options: [] };
    const qualified = { ...total, help: "Only count full-time roles after graduation." };
    assert.equal(suggestField(qualified, undefined, undefined, {}, [], undefined, { yearsExperience: "7" }).value, "");
    assert.equal(learnSiteChanges(store, [{ field: qualified, value: "3" }]).learned, 1);
    assert.ok(!store.readDetails().yearsExperience);
    assert.equal(
        suggestField(total, undefined, undefined, {}, store.answers(), undefined, store.readDetails()).value,
        "",
    );
    assert.equal(suggestField(qualified, undefined, undefined, {}, store.answers(), undefined, {}).value, "3");
    assert.equal(fieldPolicy(qualified, "yearsExperience").canSave("yearsExperience", "3"), false);
    assert.throws(() =>
        planSave(store, qualified, undefined, { action: "fill", id: "years", value: "3", remember: "yearsExperience" }),
    );
});

test("skip suppresses even proposals on existing answers", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const field: Field = {
        id: "a",
        kind: "text",
        options: [],
        autocomplete: "",
        label: "Favorite editor",
        retention: { scope: "skip", lifetime: "30" },
    };
    store.recordFact({
        question: field.label,
        answer: "Emacs",
        review: false,
        source: "site",
        meaning: literalMeaning(field.label),
        lifetime: "always",
    });
    const before = store.answers();
    const result = learnSiteChanges(store, [{ field, value: "Vim" }]);
    assert.equal(result.conflicts, 0);
    assert.deepEqual(store.answers(), before);
});

test("identical live controls keep separate plans and ambiguous replacements inherit neither", () => {
    const memory = formMemory();
    const a: Field = { id: "a", kind: "text", options: [], autocomplete: "", label: "Department" };
    const b = { ...a, id: "b" };
    const scan = { step: "one", fields: [a, b] };
    memory.observe(scan.fields, scan);
    memory.plan(a, scan, "job", { scope: "skip", lifetime: "30" });
    memory.plan(b, scan, "job", { scope: "job", lifetime: "90" });
    memory.restore(a, scan, "job");
    memory.restore(b, scan, "job");
    assert.equal(a.retention?.scope, "skip");
    assert.equal(b.retention?.scope, "job");
    const other: Field = { ...a, id: "new", retention: undefined };
    memory.restore(other, scan, "job");
    assert.equal(other.retention?.scope, "skip");
});
