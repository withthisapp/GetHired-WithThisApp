/**
 * @author GetHired Contributers
 * @package Agent Assistant
 * @namespace Test
 * @description Service Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { UsageEvent } from "@get-hired/agent-settings";
import { extractResume } from "../src/import.ts";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import type { CareerProfile } from "@get-hired/career-profile";
import { localMapping, type Field } from "../src/index.ts";
import { AssistantError, matchFields, matchOption, writeWithEvidence } from "../src/service.ts";

const client = { key: "fixture", signal: new AbortController().signal, record: () => {} };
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
    const match = () => matchFields(client, [field, ...inputs]);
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
    assert.deepEqual(await matchOption(client, profile, menu), { kind: "option", value: "Redis DB" });
    await assert.rejects(matchOption(client, { ...profile, facts: [profile.facts[1]] }, menu), AssistantError);
});

test("Sol gets only ranked confirmed evidence and drafts cannot cite unknown sources or unsupported metrics", async t => {
    const usage = openUsageStore(":memory:");
    t.after(usage.close);
    let answer = { text: "I implemented Redis caching.", sources: ["bullet"] };
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.doesNotMatch(body.input, /private note|Unverified claim/);
        if (url.endsWith("/decisions")) {
            assert.equal(body.model, "gpt-6-luna");
            return Response.json({ usage: { input_tokens: 100, output_tokens: 0,
                input_tokens_details: { cached_tokens: 20, cache_write_tokens: 40 } },
                answers: [{ type: "predicate", name: "b0", probability: 0.97 }] });
        }
        assert.equal(url, "https://api.openai.com/v1/responses");
        assert.equal(body.model, "gpt-6.2-sol");
        assert.equal(body.reasoning.effort, "medium");
        assert.equal(body.store, false);
        assert.equal(body.text.format.strict, true);
        return Response.json({ status: "completed", usage: {
            input_tokens: 200, output_tokens: 50, output_tokens_details: { reasoning_tokens: 30 },
        }, output: [
            { type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] },
        ] });
    });
    const events: UsageEvent[] = [];
    const draft = () => writeWithEvidence({ ...client, record: e => { events.push(e); usage.record(e); } }, profile, "draft", "Describe a project.");
    const result = await draft();
    assert.ok(result.kind === "answer");
    assert.equal(events[0].agent, "resume");
    assert.equal(events[0].taskId, events[1].taskId);
    const [luna, sol] = usage.summary(0);
    assert.equal(luna.feature, "draft");
    assert.equal(luna.requests, 1);
    assert.equal(luna.cost, 9.2e-6);
    assert.equal(sol.feature, "draft");
    assert.equal(sol.requests, 1);
    assert.equal(sol.output, 50);
    assert.equal(sol.reasoning, 30);
    assert.equal(sol.cost, 0.0009);
    assert.equal(usage.summary(Date.now() + 1000).length, 0);
    assert.equal(result.sources[0].statement, fact.statement);
    answer = { ...answer, sources: ["pending"] };
    await assert.rejects(draft(), AssistantError);
    answer = { text: "Improved performance by 70%.", sources: ["bullet"] };
    await assert.rejects(draft(), AssistantError);
});

test("usage excludes local matches and distinguishes missing counts, failed and cancelled requests", async t => {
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
    fetch.mock.mockImplementationOnce(async () => { controller.abort(); throw controller.signal.reason; });
    await assert.rejects(matchFields(api, [field]), AssistantError);
    const [row] = usage.summary(0);
    assert.equal(row.requests, 3);
    assert.equal(row.failed, 1);
    assert.equal(row.cancelled, 1);
    assert.equal(row.measured, 0);
    assert.equal(row.input, null);
    assert.equal(row.cost, null);
});

test("resume tool accepts only cited preview text and cannot dispatch a different action", async t => {
    const file = "private-resume.pdf";
    const pages = ["Engineer at Example", "Built a queue."];
    const data = {
        contacts: [{ field: "email", value: "invented@example.com", page: 1 }], skills: [],
        experiences: [{ page: 1, quote: pages[0], fields: { title: "Engineer", organization: "Example", start: "", end: "" },
            bullets: [{ page: 1, statement: pages[1], tags: [] }, { page: 2, statement: pages[1], tags: [] }] }],
    };
    let name = "propose_profile_change";
    const events: UsageEvent[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        assert.equal(body.store, false);
        assert.equal(body.tools.length, 1);
        assert.equal(body.tools[0].name, "propose_profile_change");
        assert.equal(body.tools[0].strict, true);
        assert.deepEqual(JSON.parse(body.input), pages.map((text, i) => ({ page: i + 1, text })));
        assert.ok(!String(init.body).includes(file));
        return Response.json({ status: "completed", output: [
            { type: "function_call", name, arguments: JSON.stringify(data) },
        ] });
    });
    const run = () => extractResume({ ...client, record: e => events.push(e) }, { file, pages });
    const draft = await run();
    assert.equal(draft.id, events[0].taskId);
    assert.equal(events[0].agent, "discovery");
    assert.equal(draft.skipped, 2);
    assert.deepEqual(draft.contacts, []);
    assert.deepEqual(draft.experiences[0].bullets, [data.experiences[0].bullets[1]]);
    name = "save_profile";
    await assert.rejects(run(), /unexpected action/);
    assert.notEqual(events[0].taskId, events[1].taskId);
});
