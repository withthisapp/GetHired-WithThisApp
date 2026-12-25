/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Pool Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import { createPool } from "../src/main/pool.ts";

test("request counts belong to the caller that scheduled the work even when another tab resumes the queue", async (t) => {
    const pool = createPool(() => {}, 1, true);
    t.after(pool.close);
    const request = (status: number, model = "gpt-6.2-sol", input = 1000) =>
        pool.run({ label: "Match form fields", priority: 0 }, async ({ taskId }) => {
            pool.record({
                taskId,
                agent: "application",
                feature: "match",
                model,
                endpoint: "responses",
                started: 0,
                duration: 1,
                outcome: status === 200 ? "success" : "failed",
                status,
                tokens: status === 200 ? { input, output: 200, cached: 300, written: 100, reasoning: 0 } : undefined,
            });
        });
    const first = pool.measure(async () => {
        await request(503);
        await request(200, "gpt-6.2-sol");
        await request(200);
    });
    const second = pool.measure(() => request(200));
    const cached = pool.measure(() => second);
    pool.pause(false);
    const tokens = { input: 1000, cached: 300, written: 100, measured: 1 };
    assert.equal((await first).requests, 3);
    assert.deepEqual(
        (await first).calls?.map((call) => [call.outcome, call.usage.cost]),
        [
            ["failed", null],
            ["success", 0.00348],
            ["success", 0.00348],
        ],
    );
    assert.deepEqual((await first).usage, {
        ...tokens,
        input: 2000,
        cached: 600,
        written: 200,
        measured: 2,
        requests: 3,
        cost: null,
    });
    assert.equal((await second).requests, 1);
    assert.deepEqual((await second).usage, { ...tokens, requests: 1, cost: 0.00348 });
    assert.equal((await cached).requests, 0);
    assert.equal((await cached).usage, undefined);
    assert.equal((await cached).calls, undefined);
    const unpriced = await pool.measure(() => request(200, "gpt-6.2-sol", 300000));
    assert.deepEqual(unpriced.usage, { ...tokens, input: 300000, requests: 1, cost: null });
});

test("a full background queue leaves room for foreground work and promotes the selected tab", async (t) => {
    const pool = createPool(() => {});
    t.after(pool.close);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const started: string[] = [];
    const add = (label: string, priority: 0 | 2) =>
        pool.run({ label, priority, jobId: label }, async () => {
            started.push(label);
            await gate;
        });
    const work = ["a", "b", "c", "d"].map((label) => add(label, 2));
    await Promise.resolve();
    assert.deepEqual(started, ["a", "b"]);
    pool.focus("d");
    work.push(add("form", 0));
    await Promise.resolve();
    assert.deepEqual(started, ["a", "b", "form"]);
    release();
    await Promise.all(work);
    assert.deepEqual(started, ["a", "b", "form", "d", "c"]);
});

test("cancelled queued work never starts, and restart marks unfinished work for manual review", async (t) => {
    const store = openUsageStore(":memory:");
    t.after(store.close);
    const pool = createPool(
        (info) => {
            if (info) {
                store.saveTask(info);
            }
        },
        2,
        true,
    );
    let calls = 0;
    const submit = () => pool.run({ label: "Prepare application", priority: 2 }, async () => ++calls);
    const first = submit();
    const second = submit();
    pool.cancel(pool.snapshot().items[0]!.id);
    await assert.rejects(first);
    pool.close();
    await assert.rejects(second);
    assert.equal(calls, 0);
    assert.deepEqual(
        store
            .recoverTasks()
            .history.map((item) => item.status)
            .sort(),
        ["cancelled", "interrupted"],
    );
});

test("a rate limit blocks other queued requests until Retry-After expires", async (t) => {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
    const pool = createPool(() => {}, 1);
    t.after(pool.close);
    let calls = 0;
    await pool.run({ label: "Analysis", priority: 1 }, async (ticket) => ticket.rateLimited("4"));
    const task = pool.run({ label: "Other tab", priority: 1 }, async () => ++calls);
    await Promise.resolve();
    assert.equal(pool.snapshot().blockedUntil, 5000);
    t.mock.timers.tick(3999);
    assert.equal(calls, 0);
    t.mock.timers.tick(1);
    assert.equal(await task, 1);
});
