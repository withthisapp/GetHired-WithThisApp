/**
 * @author GetHired Contributers
 * @package Agent Assistant
 * @namespace Test
 * @description Service Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { CareerProfile } from "@get-hired/career-profile";
import { localMapping, type Field } from "../src/index.ts";
import { AssistantError, matchFields, matchOption, writeWithEvidence } from "../src/service.ts";

const signal = new AbortController().signal;
const field: Field = { id: "test", label: "Preferred contact number", kind: "text", autocomplete: "", options: [] };
const fact = {
    id: "bullet", experienceId: "role", statement: "Implemented Redis caching.", status: "confirmed" as const,
    source: { type: "personal" as const, reference: "private note" }, createdAt: "2026", updatedAt: "2026", confirmedAt: "2026",
    tags: [{ tagId: "tag", origin: "user" as const, status: "accepted" as const }],
};
const profile: CareerProfile = {
    revision: 1, experiences: [{ id: "role", title: "Engineer", organization: "Example", start: "", end: "" }],
    facts: [fact, { ...fact, id: "pending", statement: "Unverified claim", status: "unconfirmed", confirmedAt: null }],
    tags: [{ id: "tag", type: "technology", name: "Redis", aliases: ["Redis DB"], description: "" }],
};

test("form decisions exclude sensitive fields and fail closed on low confidence or unsupported choices", async t => {
    const sensitive = ["Will you require sponsorship?", "Desired salary", "Gender", "Work authorization"];
    const inputs = sensitive.map(label => ({ ...field, label, autocomplete: "name" }));
    for (const input of inputs) assert.equal(localMapping(input), "manual");
    let confidence = 0.5;
    let choice = "phone";
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        assert.equal(url, "https://api.openai.com/v1/decisions");
        const body = JSON.parse(String(init.body));
        assert.equal(body.model, "gpt-6-luna");
        assert.equal(body.questions.length, 1);
        assert.deepEqual(JSON.parse(body.input), [{ field: "f0", label: field.label, kind: "text" }]);
        return Response.json({ answers: [{ name: "f0", type: "choice", choice, confidence }] });
    });
    const match = () => matchFields("fixture", [field, ...inputs], signal);
    assert.deepEqual(await match(), { kind: "matches", matches: { test: "manual" } });
    confidence = 0.99;
    assert.deepEqual(await match(), { kind: "matches", matches: { test: "phone" } });
    choice = "submit";
    assert.deepEqual(await match(), { kind: "matches", matches: { test: "manual" } });
});

test("a dropdown can only suggest displayed options backed by accepted tags", async t => {
    const menu = { ...field, kind: "select", label: "Which database have you used?",
        options: [{ text: "Unknown product", value: "1" }, { text: "Redis DB", value: "2" }] };
    t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.deepEqual(body.questions[0].choices, [{ value: "skip" }, { value: "t0", description: "Redis" }]);
        return Response.json({ answers: [{ name: "skill", type: "choice", choice: "t0", confidence: 0.99 }] });
    });
    assert.deepEqual(await matchOption("fixture", profile, menu, signal), { kind: "option", value: "Redis DB" });
    await assert.rejects(matchOption("fixture", { ...profile, facts: [profile.facts[1]] }, menu, signal), AssistantError);
});

test("Sol gets only ranked confirmed evidence and drafts cannot cite unknown sources or unsupported metrics", async t => {
    let answer = { text: "I implemented Redis caching.", sources: ["bullet"] };
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.doesNotMatch(body.input, /private note|Unverified claim/);
        if (url.endsWith("/decisions")) {
            assert.equal(body.model, "gpt-6-luna");
            return Response.json({ answers: [{ type: "predicate", name: "b0", probability: 0.97 }] });
        }
        assert.equal(url, "https://api.openai.com/v1/responses");
        assert.equal(body.model, "gpt-6.2-sol");
        assert.equal(body.reasoning.effort, "medium");
        assert.equal(body.store, false);
        assert.equal(body.text.format.strict, true);
        return Response.json({ status: "completed", output: [
            { type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] },
        ] });
    });
    const draft = () => writeWithEvidence("fixture", profile, "draft", "Describe a project.", signal);
    const result = await draft();
    assert.ok(result.kind === "answer");
    assert.equal(result.sources[0].statement, fact.statement);
    answer = { ...answer, sources: ["pending"] };
    await assert.rejects(draft(), AssistantError);
    answer = { text: "Improved performance by 70%.", sources: ["bullet"] };
    await assert.rejects(draft(), AssistantError);
});
