/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Test
 * @description Profile Test
 */

import { applicationHistory } from "@get-hired/career-application";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { confirmedTags, resumeEvidence } from "@get-hired/career-profile/evidence";
import { escape, layout, paginate, sheet, styles, usage } from "@get-hired/career-profile/layout";
import { classic, compose, newVersion, refreshVersion } from "@get-hired/career-profile/resume";
import { localDraft } from "@get-hired/career-profile/local";
import { folderSchema, reviewRows } from "@get-hired/career-profile/import";
import { memoryIssue, memoryVersion } from "@get-hired/career-profile/answers";
import type { CareerChange } from "@get-hired/career-profile";
import { openCareerStore } from "../src/index.ts";

const role = { kind: "work" as const, title: "Engineer", organization: "Example", start: "2021-08", end: "2023-10" };
const tech = (name: string) => ({ type: "technology" as const, name });
const skill = (name: string) => ({ type: "skill" as const, name });
const fields = {
    statement: "Paired with a teammate to add caching.",
    tags: [tech("Redis"), tech("redis"), skill("  Cache   design  "), tech("C++")],
    source: { type: "resume" as const, reference: "Private notes, page 2" },
};

test("saved answers survive restart, stay scoped and expire with their job without touching resume evidence", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gh-answers-"));
    const path = join(dir, "career.sqlite");
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const initial = openCareerStore(path);
    const revision = initial.revision();
    const job = {
        id: "a".repeat(64),
        title: "Engineer",
        host: "jobs.example",
        employer: "Example",
        description: "Job",
    };
    try {
        initial.rememberPosting(job);
        initial.rememberAnswer("Notice period?", "2 weeks", false);
        initial.rememberAnswer("NOTICE period *", "4 weeks", false);
        initial.rememberAnswer("Notice period", "3 weeks", false, job.id);
        initial.rememberAnswer("Desired salary", "Discuss", true);
    } finally {
        initial.close();
    }
    const store = openCareerStore(path);
    t.after(store.close);
    const saved = store.answers();
    assert.equal(saved.length, 3);
    assert.equal(saved.find((a) => a.jobId)?.answer, "3 weeks");
    const shared = saved.find((a) => !a.jobId && !a.review)!;
    assert.equal(shared.answer, "4 weeks");
    store.removeApplication(job.id);
    const remaining = store.answers({ action: "edit", id: shared.id, answer: "Immediately" });
    assert.equal(remaining.length, 2);
    assert.equal(remaining.find((a) => a.id === shared.id)?.answer, "Immediately");
    assert.equal(store.answers({ action: "remove", id: shared.id })[0]!.review, true);
    assert.equal(store.revision(), revision);
    assert.throws(() => store.answers({ action: "edit", id: shared.id, answer: "Stale" }));
});

test("v10 answers survive migration and conflicting learning cannot silently replace or resurrect a memory", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gh-memory-"));
    const path = join(dir, "career.sqlite");
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE jobs (id TEXT PRIMARY KEY, title TEXT, employer TEXT, host TEXT);
        CREATE TABLE application_answers (id TEXT PRIMARY KEY, question TEXT, normalized TEXT, answer TEXT,
            review INTEGER, job_id TEXT, updated INTEGER);
        CREATE UNIQUE INDEX answer_scope ON application_answers(normalized,review,ifnull(job_id,''));
        PRAGMA user_version = 10;`);
    const id = crypto.randomUUID();
    old.prepare("INSERT INTO application_answers VALUES (?,?,?,?,0,NULL,?)").run(
        id,
        "Notice period",
        "notice period",
        "Two weeks",
        1,
    );
    old.close();
    const store = openCareerStore(path);
    t.after(store.close);
    assert.equal(memoryIssue(store.answers()[0]!), "expired");
    assert.equal(store.rememberAnswer("Notice period", "One month", false, undefined, { learn: true }), "conflict");
    const pending = store.answers()[0]!;
    assert.equal(memoryIssue(pending), "conflict");
    assert.equal(pending.answer, "Two weeks");
    assert.throws(() => store.answers({ action: "resolve", id, updated: 1, accept: true }));
    const approved = store.answers({ action: "resolve", id, updated: pending.updated, accept: true })[0]!;
    assert.equal(approved.answer, "One month");
    assert.equal(memoryIssue(approved), undefined);
    assert.throws(() =>
        store.rememberAnswer("Notice period", "Old", false, undefined, { expected: memoryVersion(pending) }),
    );
    store.rememberAnswer("Notice period", "Three weeks", false, undefined, { company: "example", lifetime: "30" });
    const company = store.answers().find((a) => a.company);
    assert.ok(company && company.updated && company.company === "example");
    assert.equal(memoryIssue(company, company.updated + 30 * 86400000), "expired");
    const items = store.answers().map(({ id: answerId, updated }) => ({ id: answerId, updated }));
    assert.equal(items.length, 2);
    assert.throws(() =>
        store.answers({ action: "renew", lifetime: "365", items: [items[0], { ...items[1], updated: 0 }] }),
    );
    assert.deepEqual(
        store.answers().map(({ id: answerId, updated }) => ({ id: answerId, updated })),
        items,
    );
    assert.ok(store.answers({ action: "renew", lifetime: "365", items }).every((a) => a.lifetime === "365"));
});

test("only the current confirmed statement enters resume evidence, without private notes", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    function commit(change: CareerChange) {
        const result = store.update({ revision: store.read().revision, change });
        assert.ok(result.ok);
        return result.profile;
    }
    const experience = commit({ action: "addExperience", fields: role }).experiences[0]!;
    const experienceId = experience.id;
    const pending = commit({ action: "addFact", experienceId, fields });
    const id = pending.facts[0]!.id;
    const approve = { action: "reviewFact", id, status: "confirmed" } as const;
    assert.deepEqual(resumeEvidence(pending).experiences, []);
    assert.deepEqual(confirmedTags(pending), []);
    assert.deepEqual(
        pending.tags.map((tag) => tag.name),
        ["Redis", "Cache design", "C++"],
    );
    const confirmed = commit(approve);
    assert.ok(confirmed.facts[0]!.confirmedAt);
    assert.deepEqual(resumeEvidence(confirmed).experiences, [
        { ...experience, facts: [{ id, statement: fields.statement }] },
    ]);
    commit({ action: "editExperience", id: experienceId, fields: role });
    const unchanged = commit({ action: "editFact", id, fields });
    assert.deepEqual(unchanged.facts, confirmed.facts);
    commit({ action: "starFact", id, starred: true });
    const starred = store.read();
    assert.equal(starred.facts[0]!.starred, true);
    assert.equal(starred.facts[0]!.confirmedAt, confirmed.facts[0]!.confirmedAt);
    assert.deepEqual(newVersion(starred).highlights, [id]);
    commit({ action: "starFact", id, starred: false });
    assert.equal(store.read().facts[0]!.starred, undefined);
    assert.deepEqual(newVersion(store.read()).highlights, [id]);
    const retagged = commit({
        action: "editFact",
        id,
        fields: { ...fields, tags: [tech("C++"), skill("Distributed systems")] },
    });
    assert.equal(retagged.facts[0]!.confirmedAt, confirmed.facts[0]!.confirmedAt);
    assert.deepEqual(resumeEvidence(retagged, skill("distributed  SYSTEMS")), resumeEvidence(retagged));
    assert.deepEqual(resumeEvidence(retagged, tech("Redis")).experiences, []);
    assert.deepEqual(resumeEvidence(retagged, tech("C")).experiences, []);
    const newSource = commit({
        action: "editFact",
        id,
        fields: {
            ...fields,
            source: { ...fields.source, reference: "Revised notes" },
        },
    });
    assert.equal(newSource.facts[0]!.status, "unconfirmed");
    for (const status of ["disputed", "rejected"] as const) {
        const reviewed = commit({ action: "reviewFact", id, status });
        assert.equal(reviewed.facts[0]!.confirmedAt, null);
        assert.equal(resumeEvidence(reviewed).experiences.length, 0);
    }
    const prior = commit(approve);
    const edited = commit({ action: "editFact", id, fields: { ...fields, statement: "Designed the cache." } });
    assert.equal(edited.facts[0]!.status, "unconfirmed");
    assert.deepEqual(store.update({ revision: prior.revision, change: approve }), { ok: false, reason: "conflict" });
    assert.equal(resumeEvidence(store.read()).experiences.length, 0);
    commit(approve);
    const corrected = commit({ action: "editExperience", id: experienceId, fields: { ...role, title: "Intern" } });
    assert.equal(corrected.facts[0]!.confirmedAt, null);
    assert.deepEqual(commit({ action: "deleteExperience", id: experienceId }).facts, []);
});

test("pagination keeps a heading with its first bullet and exposes overflow without dropping text", () => {
    const page = sheet(classic);
    const rows = [
        { style: "body", text: "a" },
        { style: "title", text: "b", keep: true },
        { style: "bullet", text: "<br>" },
    ] as const;
    const plan = paginate([...rows], [page.room - 15, 10, 10], page);
    assert.deepEqual(plan.pages, [rows.slice(0, 1), rows.slice(1)]);
    const short = paginate([...rows, rows[2]], [page.room - 25, 10, 10, 10], page);
    assert.deepEqual(short.pages[1], [...rows.slice(1), rows[2]]);
    assert.ok(usage(plan, 1).percent > 100);
    assert.ok(paginate([...rows], [1, 10, page.room], page).tooTall);
    assert.match(escape(rows[2].text), /&lt;br&gt;/);
    assert.equal([...styles({ ...classic, auto: false })].length, 1);
    assert.equal([...styles(classic)].at(-1)?.design.size, 9);
});

test("automatic length balances complete entries and avoids unreadable shrinkage", () => {
    const rows = Array.from({ length: 4 }, () => ({ style: "title" as const, text: "Role" }));
    const choose = (height: number) => {
        const search = layout(rows, { pages: "auto", design: classic });
        let step = search.next();
        while (!step.done) {
            assert.ok(step.value.design.size >= 10);
            const size = step.value.design.size;
            step = search.next(rows.map(() => (height * size) / 11));
        }
        return step.value;
    };
    assert.equal(choose(260).pages.length, 1);
    const pair = choose(315);
    assert.deepEqual(
        pair.pages.map((p) => p.length),
        [2, 2],
    );
    assert.equal(pair.sheet.design.size, classic.size);
});

test("only an unambiguous saved posting can restore an application route", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const host = "example.myworkdayjobs.com";
    const route = "https://" + host + "/job/Engineer_R42";
    const job = {
        id: "a".repeat(64),
        host,
        url: route + "?source=site",
        employer: "",
        title: role.title,
        description: role.title,
    };
    store.rememberPosting(job);
    assert.equal(store.postingForForm(route)?.id, job.id);
    assert.equal(store.postingForForm(route.slice(0, -1)), undefined);
    store.rememberPosting({ ...job, id: "b".repeat(64), description: "Updated role" });
    assert.equal(store.postingForForm(route), undefined);
});

test("job history includes omitted employers and expires with its evidence", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    assert.equal(store.preferences().prepare, false);
    const { learn, reuse, applyOnOpen, ...legacy } = store.preferences();
    assert.ok(learn && reuse && applyOnOpen);
    store.savePreferences(legacy);
    assert.ok(store.preferences().learn && store.preferences().reuse);
    assert.equal(store.preferences().applyOnOpen, true);
    store.savePreferences({ ...legacy, applyOnOpen: false, learn: false, reuse: false });
    assert.equal(store.preferences().learn, false);
    assert.equal(store.preferences().reuse, false);
    assert.equal(store.preferences().applyOnOpen, false);
    store.savePreferences({ ...store.preferences(), pages: 1 });
    for (const organization of ["A", "B"]) {
        assert.ok(
            store.update({
                revision: store.revision(),
                change: { action: "addExperience", fields: { ...role, organization } },
            }).ok,
        );
    }
    const profile = store.read();
    const selection = newVersion(profile, store.preferences());
    selection.entries = selection.entries.slice(0, 1);
    const job = store.saveApplication({
        id: "a".repeat(64),
        description: role.title,
        employer: "",
        host: "example.org",
        report: { selection, ranking: [], title: role.title, bullets: [], requirements: [], resume: "" },
        answers: [],
    });
    assert.equal(store.application(job.id)?.report.selection.pages, 1);
    assert.equal(compose(selection, profile, {}).entries.length, 1);
    assert.equal(applicationHistory(profile, job).length, 2);
    assert.ok(
        store.update({
            revision: store.revision(),
            change: { action: "deleteExperience", id: profile.experiences[0]!.id },
        }).ok,
    );
    assert.equal(store.application(job.id), undefined);
    assert.equal(store.posting(job.id)?.description, role.title);
    assert.ok(store.applications()[0]!.stale);
    assert.throws(() => store.saveApplication(job), /Profile changed/);
});

test("saved versions reject stale writes and cannot restore revoked highlights", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const draft = localDraft({ file: "resume.txt", pages: ["Project: Cache\n- " + fields.statement] });
    store.stageImport(draft);
    assert.ok(store.confirmImport({ id: draft.id, revision: 0, details: {}, selected: [0] }).ok);
    const profile = store.read();
    const version = newVersion(profile);
    assert.deepEqual(compose(version, profile, {}).entries[0]!.bullets, [fields.statement]);
    const edit = {
        id: profile.facts[0]!.id,
        confirmedAt: profile.facts[0]!.confirmedAt!,
        text: fields.statement.slice(0, 8),
    };
    const saved = store.saveVersion({ ...version, rewrites: [edit] });
    assert.ok(saved);
    assert.equal(store.saveVersion(version), null);
    assert.deepEqual(compose(saved, profile, {}).entries[0]!.bullets, [edit.text]);
    assert.equal(store.read().facts[0]!.statement, fields.statement);
    const result = store.update({
        revision: profile.revision,
        change: { action: "reviewFact", id: profile.facts[0]!.id, status: "rejected" },
    });
    assert.ok(result.ok);
    const [prior] = store.versions();
    assert.ok(prior);
    assert.throws(() => compose(prior, result.profile, {}), /Profile changed/);
    assert.throws(() => store.saveVersion({ ...prior, revision: result.profile.revision }), /Profile changed/);
    const current = store.saveVersion(refreshVersion(prior, result.profile));
    assert.ok(current);
    assert.deepEqual(current.highlights, []);
    assert.deepEqual(current.rewrites, []);
    assert.equal(store.removeVersion(saved.id, saved.version), false);
    assert.equal(store.removeVersion(current.id, current.version), true);
});

test("invalid dates, missing owners, missing sources and injected approval cannot change the profile", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const created = store.update({ revision: 0, change: { action: "addExperience", fields: role } });
    assert.ok(created.ok);
    const experienceId = created.profile.experiences[0]!.id;
    const add = { action: "addFact", experienceId, fields };
    for (const change of [
        { action: "addExperience", fields: { ...role, end: "2010-12" } },
        { action: "addExperience", fields: { ...role, organization: "  " } },
        { ...add, fields: { ...fields, tags: [skill("Redis, SQL")] } },
        { ...add, experienceId: crypto.randomUUID() },
        { ...add, fields: { ...fields, statement: "   " } },
        { ...add, fields: { ...fields, tags: [tech("   ")] } },
        { ...add, fields: { ...fields, tags: [tech("C++"), 5] } },
        { ...add, fields: { ...fields, tags: [{ ...tech("Redis"), status: "accepted" }] } },
        { ...add, fields: { ...fields, tags: [{ type: "unclassified", name: "Redis" }] } },
        { ...add, fields: { ...fields, category: "skill" } },
        { ...add, fields: { ...fields, source: { type: "resume", reference: " " } } },
        { ...add, fields: { ...fields, status: "confirmed" } },
    ]) {
        assert.deepEqual(store.update({ revision: 1, change }), { ok: false, reason: "invalid" });
    }
    assert.deepEqual(store.read(), created.profile);
});

test("aliases resolve within a type and rejected suggestions stay excluded", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    function commit(change: CareerChange) {
        const result = store.update({ revision: store.read().revision, change });
        assert.ok(result.ok);
        return result.profile;
    }
    const experienceId = commit({ action: "addExperience", fields: role }).experiences[0]!.id;
    const first = commit({ action: "addFact", experienceId, fields });
    const id = first.facts[0]!.id;
    const tagId = first.tags[0]!.id;
    const edit = {
        action: "editTag" as const,
        id: tagId,
        fields: { ...tech("Redis"), aliases: ["Redis DB"], description: "Cache" },
    };
    commit(edit);
    const second = commit({
        action: "addFact",
        experienceId,
        fields: { ...fields, tags: [tech("redis db"), skill("Redis")] },
    });
    assert.equal(second.facts[1]!.tags[0]!.tagId, tagId);
    assert.equal(second.tags.length, 4);
    const collision = store.update({
        revision: second.revision,
        change: { ...edit, fields: { ...edit.fields, aliases: ["C++"] } },
    });
    assert.deepEqual(collision, { ok: false, reason: "duplicateTag" });
    assert.deepEqual(store.read(), second);
    const approved = commit({ action: "reviewFact", id, status: "confirmed" });
    assert.deepEqual(resumeEvidence(approved, tech("REDIS DB")), resumeEvidence(approved));
    assert.deepEqual(resumeEvidence(approved, skill("Redis")).experiences, []);
    const suggest = { action: "suggestTag", id, tag: skill("Redis") } as const;
    const proposed = commit(suggest);
    const proposal = proposed.facts[0]!.tags.at(-1)!;
    assert.equal(proposal.origin, "agent");
    assert.deepEqual(resumeEvidence(proposed, suggest.tag).experiences, []);
    commit({ action: "reviewTag", id, tagId: proposal.tagId, status: "rejected" });
    const again = commit(suggest);
    assert.equal(again.facts[0]!.tags.at(-1)?.status, "rejected");
    assert.deepEqual(resumeEvidence(again, suggest.tag).experiences, []);
    const accepted = commit({ action: "suggestTag", id, tag: skill("Caching") }).facts[0]!.tags.at(-1)!;
    const reviewed = commit({ action: "reviewTag", id, tagId: accepted.tagId, status: "accepted" });
    assert.deepEqual(resumeEvidence(reviewed, skill("Caching")), resumeEvidence(reviewed));
    commit({ action: "deleteTag", id: tagId });
    assert.ok(store.read().facts.every((f) => !f.tags.some((tag) => tag.tagId === tagId)));
});

test("legacy migration rolls back invalid data, preserves reviews and classifies shared keywords once", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "career-migration-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const path = join(directory, "career.sqlite");
    const experienceId = crypto.randomUUID();
    const date = "2026-01-01T00:00:00.000Z";
    const original = {
        id: crypto.randomUUID(),
        experienceId,
        statement: fields.statement,
        source: fields.source,
        status: "confirmed",
        confirmedAt: date,
        createdAt: date,
        updatedAt: date,
    };
    const legacy = new DatabaseSync(path);
    legacy.exec("CREATE TABLE career (id INTEGER PRIMARY KEY, revision INTEGER, data TEXT)");
    legacy.exec("INSERT INTO career VALUES (1, 5, '{}')");
    legacy.close();
    assert.throws(() => openCareerStore(path));
    const repaired = new DatabaseSync(path);
    assert.equal(repaired.prepare("PRAGMA user_version").get()?.user_version, 0);
    assert.equal(repaired.prepare("SELECT data FROM career").get()?.data, "{}");
    repaired.prepare("UPDATE career SET data = ?").run(
        JSON.stringify({
            experiences: [{ ...role, id: experienceId }],
            facts: [
                { ...original, category: "outcome" },
                { ...original, id: crypto.randomUUID(), keywords: ["Redis"] },
                { ...original, id: crypto.randomUUID(), keywords: ["redis"] },
            ],
        }),
    );
    repaired.close();
    const store = openCareerStore(path);
    const imported = store.read();
    assert.equal(imported.revision, 5);
    assert.deepEqual(imported.facts[0], { ...original, tags: [] });
    assert.equal(imported.tags.length, 1);
    assert.equal(imported.tags[0]!.type, "unclassified");
    const updated = store.update({
        revision: 5,
        change: {
            action: "editTag",
            id: imported.tags[0]!.id,
            fields: { ...tech("Redis"), aliases: ["Redis DB"], description: "" },
        },
    });
    assert.ok(updated.ok);
    store.close();
    const reopened = openCareerStore(path);
    t.after(reopened.close);
    const saved = reopened.read();
    assert.deepEqual(saved, updated.profile);
    assert.equal(resumeEvidence(saved, tech("redis db")).experiences[0]!.facts.length, 2);
});

test("v1 upgrade preserves career data and a repeated contact import cannot undo a clear", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "career-details-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, "career.sqlite");
    const v1 = new DatabaseSync(file);
    v1.exec(`
        CREATE TABLE profile(id, revision);
        INSERT INTO profile VALUES(1,1);
        CREATE TABLE experiences(id TEXT PRIMARY KEY,title,organization,start_date,end_date);
        CREATE TABLE bullets(id TEXT PRIMARY KEY,experience_id,content,source_type,source_reference,review_status,confirmed_at,created_at,updated_at);
        CREATE TABLE tags(id TEXT PRIMARY KEY,name,normalized_name,type,description);
        CREATE TABLE tag_aliases(tag_id,alias);
        CREATE TABLE bullet_tags(bullet_id,tag_id,origin,status);
        PRAGMA user_version = 1;
    `);
    const id = crypto.randomUUID();
    v1.prepare("INSERT INTO experiences VALUES(?,?,?,?,?)").run(
        id,
        role.title,
        role.organization,
        role.start,
        role.end,
    );
    const created = { profile: { revision: 1, experiences: [{ ...role, id }], facts: [], tags: [] } };
    v1.close();

    const store = openCareerStore(file);
    const contact = { city: "Chicago", postalCode: "01234" };
    assert.deepEqual(store.readDetails(contact), contact);
    assert.throws(() => store.saveDetails({ city: "x".repeat(251) }));
    assert.throws(() => store.saveDetails({ unknown: "value" }));
    assert.deepEqual(store.readDetails(), contact);
    store.saveDetails({});
    store.close();
    const reopened = openCareerStore(file);
    t.after(reopened.close);
    assert.deepEqual(reopened.readDetails(contact), {});
    assert.deepEqual(reopened.read(), created.profile);
});

test("review survives restart, protects concurrent edits, and only confirms selected evidence once", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "resume-review-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, "career.sqlite");
    const draft = localDraft({
        file: "Resume.pdf",
        pages: [
            "City: Seattle\nEngineer | Example | 2021-08 – 2023-10\n- Built a queue.\n- Private detail.\nSkills: Redis",
        ],
    });
    const original = openCareerStore(file);
    original.saveDetails({ city: "Denver" });
    original.stageImport(draft);
    assert.equal(original.read().experiences.length, 0);
    original.close();

    const store = openCareerStore(file);
    t.after(store.close);
    const pending = store.pendingImport()!;
    assert.equal(reviewRows(pending)[0]!.conflict, "Replaces Denver");
    const decision = { id: draft.id, revision: 0, details: pending.details, selected: [1, 3] };
    store.saveDetails({ city: "Chicago" });
    assert.deepEqual(store.confirmImport(decision), { ok: false, reason: "conflict" });
    assert.equal(store.pendingImport()!.draft.id, draft.id);
    const current = { ...decision, details: store.readDetails() };
    assert.throws(() => store.confirmImport({ ...current, selected: [0, 1, 99] }));
    assert.equal(store.read().facts.length, 0);
    const saved = store.confirmImport(current);
    assert.ok(saved.ok);
    assert.deepEqual(store.readDetails(), { city: "Chicago" });
    assert.equal(store.pendingImport(), null);
    assert.deepEqual(store.read(), saved.profile);
    assert.equal(saved.profile.tags[0]!.name, "Redis");
    assert.equal(saved.profile.facts.length, 1);
    assert.equal(saved.profile.facts[0]!.source.reference, "Resume.pdf · p. 1");
    assert.equal(resumeEvidence(saved.profile).experiences[0]!.facts[0]!.statement, "Built a queue.");
    assert.equal(store.confirmImport(current).ok, false);
    const repeat = store.stageImport({ ...draft, id: crypto.randomUUID() })!;
    assert.deepEqual(
        reviewRows(repeat).map((r) => r.duplicate),
        [false, true, false, true],
    );
    assert.ok(store.discardImport(repeat.draft.id));
    assert.deepEqual(store.read(), saved.profile);
});

test("structured previews combine all highlights and share the folder text budget", () => {
    const job = {
        name: role.organization,
        position: role.title,
        startDate: role.start + "-01",
        endDate: role.end,
        highlights: [fields.statement],
        optionalHighlights: [{ text: "Alternate wording" }],
    };
    const json = { file: "resume.json", pages: [JSON.stringify({ work: [job], metadata: "x".repeat(60000) })] };
    const yaml = {
        file: "archive/cv.YML",
        pages: ["basics:\n  location:\n    postalCode: 01234\nskills:\n  - keywords: [Redis]"],
    };
    const batch = { previous: null, documents: [json, yaml] };
    assert.ok(folderSchema.safeParse(batch).success);
    assert.equal(folderSchema.safeParse({ ...batch, documents: [json, json] }).success, false);
    const [item] = localDraft(json, true).experiences;
    assert.ok(item);
    assert.deepEqual(item.fields, role);
    assert.deepEqual(
        item.bullets.map((b) => b.statement),
        [...job.highlights, job.optionalHighlights[0]!.text],
    );
    const other = localDraft(yaml, true);
    assert.equal(other.contacts[0]!.value, "01234");
    assert.deepEqual(other.skills[0]!.tag, skill("Redis"));
    assert.throws(() => localDraft({ file: "cv.yaml", pages: ["basics: &a {name: Example}\ncopy: *a"] }));
    assert.throws(() => localDraft({ file: "config.json", pages: ['{"email":"other@example.org"}'] }));
});

test("independent projects survive review and stay distinct from an employer's same-name project", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const name = "Cache";
    const tag = "Cache (Redis, SQL)";
    const draft = localDraft({
        file: "resume.json",
        pages: [
            JSON.stringify({
                projects: [
                    { name, highlights: [fields.statement] },
                    { name, entity: role.organization },
                ],
                work: [{ position: role.title }],
                skills: [{ keywords: [tag] }],
            }),
        ],
    });
    assert.equal(draft.skipped, 1);
    const pending = store.stageImport(draft)!;
    assert.deepEqual(
        reviewRows(pending).map((r) => r.duplicate),
        [false, false, false],
    );
    assert.ok(store.confirmImport({ id: draft.id, revision: 0, details: {}, selected: [0, 1, 2] }).ok);
    const saved = store.read();
    assert.deepEqual(
        saved.experiences.map((e) => e.organization),
        [null, role.organization],
    );
    assert.equal(saved.tags[0]!.name, tag);
    assert.equal(resumeEvidence(saved).experiences[0]!.facts[0]!.statement, fields.statement);
    const text = localDraft({
        file: "project.md",
        pages: ["Project: " + name + "\n- " + fields.statement + "\nSkills: " + tag + ", SQL，工具（甲，乙）"],
    });
    assert.deepEqual(
        text.skills.map((s) => s.tag.name),
        [tag, "SQL", "工具（甲，乙）"],
    );
    assert.deepEqual(
        reviewRows(store.stageImport(text)!).map((r) => r.duplicate),
        [true, true, false, false],
    );
});
