/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Batch Test
 */

import { scanStatus } from "../src/application/use-scan.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { automaticMemory, fieldPolicy, type Field, type Materials } from "@get-hired/career-application";
import { autofill } from "../src/application/autofill.ts";
import { fieldKey, pendingBatch, pendingRows } from "../src/application/batch.ts";
import { decisionLog } from "../src/application/decision-log.ts";
import { measureAutofill, runBatch } from "../src/application/run-batch.ts";
import { applicationScope, continues, createFormRun } from "../src/application/session.ts";
import type { Scan } from "../src/application/state.ts";

test("generic forms keep the job across equivalent links and unnumbered steps, never across known jobs", () => {
    const page = { journey: 1, url: "https://jobs.example/form?jobId=A" };
    const start = applicationScope(page);
    const step = (path: string) => applicationScope({ ...page, url: new URL(path, page.url).href });
    assert.ok(continues(start, step("/apply?source=search&job_id=A")));
    assert.ok(continues(start, step("/profile")));
    assert.ok(!continues(start, step("/form?jobId=B")));
    assert.ok(!continues(start, step("/apply?PostingID=B")));
    assert.ok(!continues(start, step("https://other.example/form")));
    assert.ok(!continues(start, applicationScope({ ...page, journey: 2 })));
    assert.ok(!continues(start, applicationScope(page, "other materials")));
});

test("Stop aborts the active operation and its late completion cannot release a replacement", async () => {
    const changes: boolean[] = [];
    const busy = (value: boolean) => void changes.push(value);
    let cancelled = 0;
    const run = createFormRun({ cancel: () => void cancelled++ });
    const first = run.execute(async (signal) => {
        await Promise.resolve();
        assert.ok(signal.aborted);
    }, busy);
    run.cancel();
    run.cancel();
    const second = run.execute(async (signal) => {
        await first;
        assert.ok(run.busy);
        assert.ok(!signal.aborted);
        await run.execute(async () => assert.fail("overlapping write"), busy);
    }, busy);
    await second;
    assert.equal(cancelled, 1);
    assert.deepEqual(changes, [true, false, true, false]);
});

test("a remounted control does not trigger another request, but a changed choice does", () => {
    const field = {
        id: "one",
        kind: "select",
        label: "City",
        autocomplete: "",
        options: [{ text: "Chicago", value: "1" }],
    };
    const seen = new Set([fieldKey(field, "location")]);
    const scan: Scan = { kind: "fields", add: [], step: "location", fields: [{ ...field, id: "two" }] };
    assert.deepEqual(pendingBatch(scan), scan.fields);
    assert.equal(pendingBatch(scan, seen), undefined);
    scan.fields = [{ ...field, options: [{ text: "Seattle", value: "2" }] }];
    assert.deepEqual(pendingBatch(scan, seen), scan.fields);
});
test("address selectors wait for refreshed children without blocking other fields or repeating multi-selects", () => {
    const menu = (label: string) => ({ label, kind: "select", autocomplete: "", id: label, options: [] });
    const country = { ...menu("Country"), required: true };
    const state = menu("State");
    const city = menu("City");
    const other = { ...city, id: "other", group: "Other address" };
    const email = { ...menu("Email"), kind: "email" };
    const scan: Scan = {
        kind: "fields",
        fields: [city, email, state, country, other, { ...menu("Skills"), appendable: true }],
        add: [],
    };
    assert.deepEqual(pendingBatch(scan), [email, country, other]);
    const seen = new Set([fieldKey(country), fieldKey(email), fieldKey(other)]);
    assert.equal(pendingBatch(scan, seen), undefined);
    const updated = { ...state, id: "fresh", options: [{ text: "Illinois", value: "IL" }] };
    scan.fields = [city, updated];
    assert.deepEqual(pendingBatch(scan, seen), [updated]);
    seen.add(fieldKey(updated));
    assert.deepEqual(pendingBatch(scan, seen), [city]);
    scan.fields = [city, { ...updated, siteOnly: true, unverified: true }];
    assert.equal(pendingBatch(scan, seen), undefined);
});

test("Workday waits for the delayed file control and only schedules the upload once", () => {
    const scan: Scan = {
        kind: "fields",
        fields: [],
        add: [],
        platform: "Workday",
        step: "resume",
        settings: { upload: true },
    };
    const seen = new Set<string>();
    assert.equal(pendingBatch(scan, seen), undefined);
    scan.resume = "file";
    assert.deepEqual(pendingBatch(scan, seen), []);
    seen.add(JSON.stringify(["resume", "resume"]));
    assert.equal(pendingBatch(scan, seen), undefined);
});

test("autofill leaves unsupported Yes/No answers for review without suppressing usable sources", async () => {
    const radio: Field = {
        id: "product",
        kind: "select",
        control: "radio",
        label: "Are you a product user?",
        options: ["No", "Yes"].map((text) => ({ text, value: text })),
        autocomplete: "",
    };
    const policy = fieldPolicy(radio);
    assert.ok(policy.allowMatch);
    assert.equal(automaticMemory(radio, policy, "Yes"), undefined);
    const materials = { id: "job", employer: "Example" } as Materials;
    assert.equal(automaticMemory(radio, policy, "Yes", materials), "job");
    const saved = { id: "prior", question: "Do you use the product?", answer: "Yes", review: false };
    async function match(fields: Field[], details = {}, answers: (typeof saved)[] = []) {
        const ids: string[] = [];
        await autofill(fields, {
            plan: { kind: "plan", action: "fill_fields", answer: true, prepare: false, attach: false },
            scan: { kind: "fields", fields, add: [], settings: { reuse: true } },
            draft: { key: "step", remember: {}, memory: {}, matches: {}, edits: {}, rows: {} },
            details,
            answers,
            seen: new Set(),
            application: { materials, accept() {} },
            update() {},
            async request(input) {
                assert.ok(input.action === "match");
                ids.push(...input.ids);
                return { kind: "matches", matches: {} };
            },
        });
        return ids;
    }
    assert.deepEqual(
        await match([
            radio,
            { ...radio, id: "travel", label: "Willing to travel 25%?" },
            { ...radio, id: "workday", questionnaire: true },
            { ...radio, id: "search", control: "autocomplete", custom: true },
        ]),
        ["travel", "workday", "search"],
    );
    assert.deepEqual(await match([radio], {}, [saved]), [radio.id]);
    const numbered = { ...radio, options: radio.options.map((option, i) => ({ ...option, value: String(i) })) };
    assert.deepEqual(await match([numbered], { yearsExperience: "1" }, [{ ...saved, answer: "1" }]), []);
    assert.deepEqual(await match([{ ...radio, label: "Would you move?" }], { relocation: "Yes" }), [radio.id]);
});

test("autofill statistics count verified writes across steps without treating uploads or navigation as answers", async () => {
    const field = (kind: string) => ({ id: kind, label: kind, kind, autocomplete: "", options: [] });
    const luna = { requests: 1, measured: 1, input: 500, cached: 100, written: 0, cost: 0.000041 };
    const assistant = {
        async run({ action }: { action: string }) {
            const progress = { kind: "progress" as const, count: 1 };
            if (action === "upload") {
                return progress;
            }
            return action === "next"
                ? {
                      ...progress,
                      requests: 1,
                      luna: { requests: 1, measured: 0, input: null, cached: null, written: null, cost: null },
                  }
                : { ...progress, requests: 2, luna };
        },
    };
    const first = measureAutofill(assistant, [field("email"), field("text"), field("tel"), field("file")]);
    await first.run({
        action: "batch",
        values: [
            { id: "email", value: "mail" },
            { id: "tel", value: "phone" },
        ],
    });
    await first.run({ action: "upload", id: "file" });
    const before = first.snapshot();
    const next = measureAutofill(assistant, [], before);
    await next.run({ action: "next", id: "continue" });
    const totals = next.snapshot();
    assert.equal(before.requests, 2);
    assert.deepEqual(before.luna, { requests: 1, measured: 1, input: 500, cached: 100, written: 0, cost: 0.000041 });
    assert.equal(totals.requests, 3);
    assert.deepEqual(totals.luna, { ...luna, requests: 2, cost: null });
    assert.equal(totals.fields, 3);
    assert.equal(totals.attempts, 2);
    assert.equal(totals.verified, 1);
    assert.ok(totals.milliseconds >= before.milliseconds);
});

test("Luna logs explain a declined choice once without exposing IDs or unrelated decisions", () => {
    const call = {
        outcome: "success" as const,
        usage: { requests: 1, measured: 0, input: null, cached: null, written: null, cost: null },
    };
    const field = { id: "private", kind: "text", label: "Location", autocomplete: "", options: [] };
    const fieldIds = [field.id];
    const saved = { ...field, id: "saved", label: "Question" };
    const cached = { ...field, id: "cached", label: "Town" };
    const lines = decisionLog([field, saved, cached], {
        kind: "matches",
        matches: { private: "ask", saved: { answerId: "private-answer" }, cached: "city" },
        decisions: {
            private: { confidence: 0.72 },
            saved: { confidence: 0.82, reuse: 0.96 },
            cached: { confidence: 0.97, cached: true },
        },
        calls: [
            {
                ...call,
                feature: "match",
                decisions: [
                    { fieldIds, slot: "f0", choice: "city", confidence: 0.72, reason: "low_confidence" },
                    { fieldIds, slot: "source0", choice: "profile_detail", confidence: 0, reason: "low_confidence" },
                    { fieldIds, slot: "ttl0", choice: "always", reason: "accepted" },
                    { fieldIds: [saved.id], slot: "f1", choice: "ask", confidence: 0.82, reason: "low_confidence" },
                ],
            },
        ],
    });
    assert.deepEqual(lines, [
        "Location · ask · city 72% (low confidence) · Source profile detail 0% (low confidence)",
        "Question · Saved answer · 96%",
        "Town · city · 97% · Cached",
    ]);
    const progress = decisionLog([], {
        kind: "progress",
        count: 1,
        calls: [
            {
                ...call,
                feature: "flow",
                decisions: [
                    { slot: "action", choice: "fill_fields", confidence: 0.98, reason: "accepted" },
                    { slot: "stage", confidence: 0.97, reason: "accepted" },
                ],
            },
            {
                ...call,
                feature: "option",
                decisions: [{ slot: "recovery", choice: "search_keyword", confidence: 0.99, reason: "accepted" }],
            },
        ],
    });
    assert.deepEqual(progress, ["Plan · fill fields 98% · stage 97%", "Recovery · search keyword 99%"]);
});

test("repeated or ambiguous controls cannot add duplicate history rows", () => {
    const add = { id: "add", section: "work", count: 1 } as const;
    const scan: Scan = { kind: "fields", step: "history", fields: [], add: [add] };
    const history = Array.from({ length: 23 }, () => ({ kind: "work" as const }));
    const [first] = pendingRows(scan, undefined, history);
    assert.ok(first);
    assert.equal(first.count, 20);
    assert.deepEqual(pendingRows(scan, new Set([first.key]), history), []);
    scan.add.push({ ...add, id: "other" });
    assert.deepEqual(pendingRows(scan, undefined, history), []);
});

test("cancelling while the step plan is pending prevents a late result from starting an application", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const batch = runBatch(
        [],
        {
            scan: { kind: "fields", token: "step", fields: [], add: [] },
            draft: { key: "page", remember: {}, memory: {}, matches: {}, edits: {}, rows: {} },
            details: {},
            answers: [],
            seen: new Set(),
            update: () => {},
            application: { accept: () => {} },
        },
        {
            signal: controller.signal,
            jobId: undefined,
            report: () => {},
            log: () => {},
            run: async (request) => {
                calls.push(request.action);
                controller.abort();
                return { kind: "plan", action: "fill_fields", prepare: false, answer: false, attach: false };
            },
            begin: async () => {
                calls.push("begin");
            },
        },
    );
    await assert.rejects(batch, { name: "AbortError" });
    assert.deepEqual(calls, ["plan"]);
});

test("a rescan keeps the preview but only the current, active scan can autofill", () => {
    const scan: Scan = { kind: "fields", fields: [], add: [] };
    const snapshot = { scan, version: 1 };
    assert.equal(scanStatus(snapshot, 1, false).fresh, true);
    assert.deepEqual(scanStatus(snapshot, 2, false), { scan, scanError: false, fresh: false });
    assert.equal(scanStatus(snapshot, 1, true).fresh, false);
    assert.equal(scanStatus({ ...snapshot, invalidated: true }, 1, false).fresh, false);
    assert.equal(scanStatus({ scan, version: undefined }, undefined, false).fresh, true);
});
