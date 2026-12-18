/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Review Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldEdits } from "../src/application/field-edits.ts";
import type { PanelDraft } from "../src/application/state.ts";
import { chooseHistoryRow } from "../src/application/review.ts";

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
    const draft: PanelDraft = {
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
    edit().setEdit("revised");
    assert.equal(draft.remember.answer, "job");
    assert.equal(draft.memory.answer?.replace, undefined);
    edit().setEdit("");
    edit().setEdit("new draft", true);
    assert.ok(Object.hasOwn(draft.remember, "answer"));
    assert.equal(draft.remember.answer, undefined);
});
