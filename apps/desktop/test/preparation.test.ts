/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Preparation Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { newVersion } from "@get-hired/career-profile/resume";
import { createPool } from "../src/main/pool.ts";
import { createPreparation } from "../src/main/preparation.ts";

test("forgetting a job cancels its drafts and a recreated job gets an independent request", async (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const pool = createPool(() => {}, 2, true);
    t.after(pool.close);
    const preparation = createPreparation(
        pool,
        () => store,
        async () => undefined,
        () => {},
        () => undefined,
        () => [],
        () => {},
        () => {},
        () => {
            throw new Error("Unexpected render");
        },
    );
    t.after(preparation.close);
    const selection = newVersion(store.read(), store.preferences());
    const job = store.saveApplication({
        id: "a".repeat(64),
        description: "Engineer",
        employer: "Example",
        host: "example.org",
        report: { selection, strategy: "", title: "Engineer", bullets: [], requirements: [], resume: "" },
        answers: [],
    });
    const draft = () => preparation.answer(job.id, "Why apply?", 500);
    const first = draft();
    const cancelled = assert.rejects(first, /cancelled/);
    preparation.forget(job.id);
    store.saveApplication({ ...job, report: { ...job.report, selection: newVersion(store.read()) } });
    const second = draft();
    const stop = assert.rejects(second, /cancelled/);
    const statuses = pool.snapshot().items.map((item) => item.status);
    pool.close();
    await Promise.all([cancelled, stop]);
    assert.deepEqual(statuses, ["queued", "cancelled"]);
});
