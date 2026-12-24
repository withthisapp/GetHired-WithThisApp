/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Memory Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { memoryVersion } from "@get-hired/career-profile/answers";
import type { Field } from "@get-hired/career-application";
import { formMemory, learnSiteChanges, planSave } from "../src/main/application/memory.ts";

test("a replacement control retains the skip decision and edits target the original verified answer", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.savePreferences({ ...store.preferences(), learn: true });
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
    store.rememberAnswer("Preferred programming language", "Python", false, undefined, { lifetime: "365" });
    const original = store.answers()[0]!;
    memory.reused(field, step, "job", { version: memoryVersion(original), answerId: original.id });
    assert.equal(edit("Rust").conflicts, 1);
    assert.deepEqual(
        store.answers().map((a) => [a.id, a.answer, a.proposed, a.lifetime]),
        [[original.id, "Python", "Rust", "365"]],
    );
    store.answers({ action: "remove", id: original.id });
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
    store.savePreferences({ ...store.preferences(), learn: true });
    const skipped = { ...field, retention: { scope: "skip", lifetime: "always" } as const };
    learnSiteChanges(store, [{ field: skipped, value: request.value }], undefined, posting);
    assert.throws(() => planSave(store, field, undefined, request, "other", posting));
    const commit = planSave(store, field, undefined, request, undefined, posting);
    assert.ok(commit);
    assert.equal(store.posting(posting.id), undefined);
    assert.equal(store.answers().length, 0);
    commit();
    assert.equal(store.posting(posting.id)?.employer, posting.employer);
    assert.equal(store.answers()[0]?.jobId, posting.id);
});
