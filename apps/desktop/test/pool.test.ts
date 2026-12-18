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
