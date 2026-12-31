/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Test
 * @description Tracker Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rates } from "@get-hired/career-application";
import { newVersion } from "@get-hired/career-profile/resume";
import { openCareerStore } from "../src/index.ts";

const source = {
    url: "https://jobs.lever.co/example/123?utm_source=search#apply",
    title: "Engineer",
    employer: "Example",
    location: "Chicago",
    description: "Build a search product",
    jobId: "a".repeat(64),
};
const start = { action: "begin" as const, pageId: 1, source, again: false, step: "Experience" };

test("posting hints preserve the normalized overlap threshold without merging jobs", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const { run } = store.tracker;
    const terms = Array.from({ length: 20 }, (_, i) => "Word" + i);
    const saved = run({ action: "save", source: { ...source, description: terms.join(" ") } });
    const lookup = (count: number) =>
        run({
            action: "check",
            source: {
                ...source,
                url: "https://jobs.lever.co/example/456",
                employer: "Other",
                description: terms.slice(0, count).join("   ").toUpperCase(),
            },
        });
    assert.equal(lookup(16).match?.id, saved.match.id);
    assert.equal(lookup(15).match, undefined);
    assert.equal(run({ action: "list" }).records.length, 1);
});

test("browsing creates nothing, stable identities resume a draft and repeat applications require a new attempt", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const { run } = store.tracker;
    assert.equal(run({ action: "check", source }).match, undefined);
    assert.equal(run({ action: "list" }).records.length, 0);
    const saved = run({ action: "save", source }).match;
    assert.equal(saved.status, "Saved");
    assert.equal(saved.url, "https://jobs.lever.co/example/123");
    const started = run({ ...start, source: { ...source, url: saved.url + "/apply" } }).match;
    assert.equal(started.id, saved.id);
    assert.equal(started.url, saved.url);
    assert.equal(started.status, "Applying");
    const possible = run({ action: "check", source: { ...source, url: "https://jobs.lever.co/example/456" } });
    assert.ok(possible.similar);
    const second = run({ ...start, step: "Questions" }).match;
    assert.equal(second.id, saved.id);
    const confirmed = { action: "confirm" as const, pageId: 1, id: saved.id };
    run(confirmed);
    assert.equal(run(confirmed).item.events.filter((e) => e.message.startsWith("Applied")).length, 1);
    assert.ok(run(start).error);
    const next = run({ ...start, again: true }).match;
    assert.notEqual(next.id, saved.id);
    assert.equal(run({ action: "list" }).records.length, 2);
    run({ action: "remove", id: next.id });
    assert.equal(run({ action: "check", source }).match?.id, saved.id);
});

test("a Workday guest application matches the original posting even when opened from the form", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const url = "https://example.myworkdayjobs.com/en-US/jobs/job/Berlin/Engineer_R42";
    const record = store.tracker.run({ ...start, source: { ...source, url: url + "/apply/applyManually" } }).match;
    const found = store.tracker.run({ action: "check", source: { ...source, url } });
    assert.equal(found.match?.id, record.id);
    assert.equal(found.similar, false);
});

test("a continuation follows an unidentified step but cannot redirect a different job's receipt", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const { run } = store.tracker;
    const form = { url: "https://example.com/apply", title: "Careers", employer: "", location: "", description: "" };
    const other = { ...form, url: form.url + "?jobId=B" };
    const saved = run({ action: "save", source: other }).match;
    const a = run({ ...start, source: { ...form, url: form.url + "?jobId=A" } }).match;
    const step = run({ ...start, source: form, continuing: a.id, step: "Questions" }).match;
    assert.equal(step.id, a.id);
    assert.equal(step.url, a.url);
    const before = run({ action: "detail", id: a.id }).item;
    const b = run({ ...start, source: other, continuing: a.id, step: "Contact" }).match;
    assert.equal(b.id, saved.id);
    assert.equal(run({ action: "confirm", id: b.id, pageId: 1 }).item.status, "Applied");
    const c = run({ ...start, source: { ...form, url: form.url + "?jobId=C" }, continuing: a.id }).match;
    assert.notEqual(c.id, a.id);
    assert.equal(c.url, form.url + "?jobId=C");
    assert.deepEqual(run({ action: "detail", id: a.id }).item, before);
});

test("job paths isolate receipts and match the posting when reopened from its form", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const { run } = store.tracker;
    const first = {
        url: "https://example.com/jobs/123/apply",
        title: "Careers",
        employer: "",
        location: "",
        description: "",
    };
    const second = { ...first, url: "https://example.com/jobs/456/apply" };
    const a = run({ ...start, source: first }).match;
    const b = run({ ...start, source: second, continuing: a.id, step: "Contact" }).match;
    assert.notEqual(a.id, b.id);
    assert.equal(run({ action: "confirm", id: b.id, pageId: 1 }).item.status, "Applied");
    const original = run({ action: "detail", id: a.id }).item;
    assert.equal(original.step, start.step);
    assert.equal(original.status, "Applying");
    assert.equal(run({ action: "list" }).records.length, 2);
    assert.equal(run({ action: "check", source: { ...first, url: "https://example.com/jobs/123" } }).match?.id, a.id);
    const reopened = { ...second, url: "https://example.com/jobs/456/application?utm_source=search" };
    assert.equal(run({ action: "check", source: reopened }).match?.id, b.id);
    assert.ok(run({ ...start, source: reopened }).error);
});

test("an exact saved link takes precedence over a stale continuation without platform IDs", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const { run } = store.tracker;
    const a = { ...source, jobId: undefined, url: "https://example.com/vacancies/first" };
    const b = { ...a, url: "https://example.com/vacancies/second" };
    const saved = run({ action: "save", source: b }).match;
    const prior = run({ ...start, source: a }).match;
    const current = run({ ...start, source: { ...b, url: b.url + "?utm_source=search" }, continuing: prior.id });
    assert.equal(current.match?.id, saved.id);
    assert.equal(current.match?.status, "Applying");
});

test("a submitted snapshot survives cache invalidation, deletion and restart without protected answers", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gh-tracker-"));
    const path = join(dir, "career.sqlite");
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const store = openCareerStore(path);
    const report = {
        title: source.title,
        selection: newVersion(store.read()),
        strategy: "",
        claims: [],
        requirements: [],
        resume: "Original",
    };
    store.saveApplication({
        report,
        host: "jobs.lever.co",
        id: source.jobId,
        description: source.description,
        employer: source.employer,
        answers: [],
    });
    const { id } = store.tracker.run(start, report).match;
    const question = "Why this role?";
    store.tracker.answer(id, { question, draft: "First" });
    store.tracker.answer(id, { question, answer: "Final" });
    store.tracker.answer(id, { question: "Desired salary", answer: "Private" });
    store.tracker.attach(id, new Uint8Array([1, 2, 3]), "Classic", "first");
    store.tracker.run({ action: "confirm", id, pageId: 1 });
    store.tracker.answer(id, { question, answer: "Later" });
    assert.throws(() => store.tracker.attach(id, new Uint8Array([4]), "Modern"), /frozen PDF/);
    store.tracker.saveReport(id, { ...report, resume: "Later" });
    assert.ok(
        store.update({
            revision: 0,
            change: {
                action: "addExperience",
                fields: { kind: "work", title: "Other", organization: "Employer", start: "", end: "" },
            },
        }).ok,
    );
    assert.equal(store.application(source.jobId), undefined);
    assert.equal(store.removeApplication(source.jobId), true);
    store.close();
    const restored = openCareerStore(path);
    t.after(restored.close);
    const { run } = restored.tracker;
    const item = run({ action: "detail", id }).item;
    assert.equal(item.report?.resume, "Original");
    assert.deepEqual(item.answers, [{ question, draft: "First", answer: "Final" }]);
    assert.deepEqual(run({ action: "pdf", id }).bytes, new Uint8Array([1, 2, 3]));
    run({ action: "edit", id, status: "Interview", followUp: "2026-10-01", notes: "Recruiter call" });
    run({ action: "edit", id, status: "Rejected" });
    const rejected = run({ action: "detail", id }).item;
    assert.equal(rejected.status, "Rejected");
    assert.equal(rejected.notes, "Recruiter call");
    assert.equal(run({ action: "due", day: "2026-10-02" }).due, 1);
    assert.equal(rates(run({ action: "list" }).records).interviewRate, "100%");
    run({ action: "remove", id });
    assert.equal(run({ action: "due", day: "2026-10-02" }).due, 0);
    assert.equal(run({ action: "pdf", id }).bytes, undefined);
});

test("unreadable answers stay intact while the rest of the snapshot remains available", (t) => {
    const root = mkdtempSync(join(tmpdir(), "tracker-answers-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const path = join(root, "career.sqlite");
    const store = openCareerStore(path);
    const db = new DatabaseSync(path);
    t.after(() => {
        db.close();
        store.close();
    });
    const { id } = store.tracker.run(start).match;
    const read = () => store.tracker.run({ action: "detail", id }).item;
    assert.deepEqual(read().answers, []);
    for (const raw of ["{", "{}", '[{"question":"Why?", "answer":{}}]']) {
        db.prepare("UPDATE application_snapshots SET answers=?").run(raw);
        store.tracker.answer(id, { question: "Why?", answer: "New" });
        const detail = read();
        assert.equal(detail.description, source.description);
        assert.equal(detail.answers, null);
        assert.equal(db.prepare("SELECT answers FROM application_snapshots").get()?.answers, raw);
    }
});
