/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Batch Test
 */

import { scanStatus } from "../src/application/use-scan.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldKey, pendingBatch, pendingRows } from "../src/application/batch.ts";
import { runBatch } from "../src/application/run-batch.ts";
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
