/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Preparation Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { mayPrepare } from "@get-hired/career-profile";
import { newVersion } from "@get-hired/career-profile/resume";
import { createApplicationWork } from "../src/main/application/work.ts";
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
        report: { selection, strategy: "", title: "Engineer", claims: [], requirements: [], resume: "" },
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

test("another application edit does not interrupt in-flight work, but disabling reuse does", async (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const pool = createPool(() => {});
    t.after(pool.close);
    const target = { kind: "textarea" as const, label: "Cover letter", help: "", limit: 1000 };
    const save = (id: string) =>
        store.saveApplication({
            id: id.repeat(64),
            description: "Engineer",
            employer: "Example",
            host: "example.org",
            answers: [],
            report: {
                selection: newVersion(store.read()),
                title: "Engineer",
                strategy: "",
                claims: [],
                requirements: [],
                resume: "",
            },
            letter: { id: crypto.randomUUID(), target, context: "", text: "Draft", passages: [], edited: false },
        });
    const a = save("a"),
        b = save("b");
    for (const disable of [false, true]) {
        const work = createApplicationWork(
            pool,
            () => store,
            async () => {
                if (disable) {
                    store.savePreferences({ ...store.preferences(), memory: "learn" });
                } else {
                    assert.ok(store.editLetter(b.id, b.letter!.id, "Different"));
                }
                return undefined;
            },
            () => {},
            () => ({ resume: async () => ({ pages: [] }), letter: async () => ({ pages: [] }) }),
        );
        const attempt = work.letter(a.id, target, true);
        await assert.rejects(attempt, disable ? /writing preferences/ : /Save or unlock/);
        assert.equal(store.application(a.id)?.letter?.id, a.letter?.id);
    }
});

test("revoking background preparation blocks a queued job before key access", async (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const pool = createPool(() => {}, 2, true);
    t.after(pool.close);
    const post = {
        id: "b".repeat(64),
        title: "Engineer",
        description: "Engineer",
        employer: "Example",
        host: "example.org",
    };
    let requests = 0;
    const work = createApplicationWork(
        pool,
        () => store,
        async () => {
            requests++;
            return undefined;
        },
        () => {},
        () => ({ resume: async () => ({ pages: [] }), letter: async () => ({ pages: [] }) }),
    );
    const allowed = () => mayPrepare(store.permissions(), false);
    await assert.rejects(work.prepare(post, allowed), /Automatic preparation is off/);
    assert.equal(store.posting(post.id), undefined);
    store.savePreferences({ ...store.preferences(), background: true });
    const pending = work.prepare(post, allowed);
    store.savePreferences({ ...store.preferences(), background: false });
    pool.pause(false);
    await assert.rejects(pending, /Automatic preparation is off/);
    assert.equal(requests, 0);
    assert.equal(store.application(post.id), undefined);
});
