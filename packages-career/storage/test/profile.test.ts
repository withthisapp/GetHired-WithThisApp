/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Test
 * @description Profile Test
 */

import { applicationHistory, resumeContent } from "@get-hired/career-application";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { confirmedTags, resumeEvidence } from "@get-hired/career-profile/evidence";
import { escape, layout, paginate, sheet, styles, usage } from "@get-hired/career-profile/layout";
import { applyChoices, classic, compose, newVersion, refreshVersion } from "@get-hired/career-profile/resume";
import { localDraft } from "@get-hired/career-profile/local";
import { folderSchema, reviewRows } from "@get-hired/career-profile/import";
import { memoryIssue, memoryVersion } from "@get-hired/career-profile/answers";
import type { CareerChange } from "@get-hired/career-profile";
import { literalMeaning } from "@get-hired/career-profile/answers";
import { createTransaction } from "../src/transaction.ts";
import { careerSchemaVersion, openCareerStore } from "../src/index.ts";

const role = { kind: "work" as const, title: "Engineer", organization: "Example", start: "2021-08", end: "2023-10" };
const tech = (name: string) => ({ type: "technology" as const, name });
const skill = (name: string) => ({ type: "skill" as const, name });
const fields = {
    statement: "Paired with a teammate to add caching.",
    tags: [tech("Redis"), tech("redis"), skill("  Cache   design  "), tech("C++")],
    source: { type: "resume" as const, reference: "Private notes, page 2" },
};

function fact(question: string, answer: string, review = false) {
    return {
        question,
        answer,
        review,
        lifetime: "always" as const,
        source: "site" as const,
        meaning: literalMeaning(question),
    };
}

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
        const event = fact("Can you attend?", "Yes");
        for (const context of ["posting", "dependent", "employer", "location"] as const) {
            assert.throws(
                () => initial.recordFact({ ...event, meaning: { ...event.meaning, context } }),
                /Invalid fact/,
            );
        }
        assert.throws(() => initial.recordFact({ ...event, source: "review" }), /Invalid fact/);
        assert.throws(() => initial.recordFact({ ...event, source: "panel" }), /Invalid fact/);
        assert.throws(
            () => initial.recordFact({ ...event, meaning: { ...event.meaning, purpose: "applicant" } }),
            /Invalid fact/,
        );
        initial.recordFact(fact("Notice period?", "2 weeks"));
        initial.recordFact(
            {
                ...fact("NOTICE period *", "4 weeks"),
                source: "panel",
                meaning: {
                    purpose: "fact",
                    context: "general",
                    expiresOnAnswerDate: false,
                    subject: "Notice before starting",
                    queries: ["availability"],
                    qualifiers: [{ name: "unit", value: "weeks" }],
                },
            },
            memoryVersion(initial.answers()[0]!),
        );
        initial.recordFact({ ...fact("Notice period", "3 weeks"), jobId: job.id });
        initial.recordFact(fact("Desired salary", "Discuss", true));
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
    assert.equal(shared.source, "panel");
    assert.deepEqual(shared.meaning, {
        purpose: "fact",
        context: "general",
        expiresOnAnswerDate: false,
        subject: "Notice before starting",
        queries: ["availability"],
        qualifiers: [{ name: "unit", value: "weeks" }],
    });
    store.removeApplication(job.id);
    const remaining = store.answers({ action: "edit", id: shared.id, updated: shared.updated, answer: "Immediately" });
    assert.equal(remaining.length, 2);
    assert.equal(remaining.find((a) => a.id === shared.id)?.answer, "Immediately");
    assert.throws(() => store.answers({ action: "remove", id: shared.id, updated: shared.updated }));
    assert.equal(
        store.answers({
            action: "remove",
            id: shared.id,
            updated: remaining.find((a) => a.id === shared.id)!.updated,
        })[0]!.review,
        true,
    );
    assert.equal(store.revision(), revision);
    assert.throws(() => store.answers({ action: "edit", id: shared.id, updated: shared.updated, answer: "Stale" }));
});

test("conflicting learning cannot silently replace or resurrect a memory", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    store.recordFact(fact("Notice period", "Two weeks"));
    const { id } = store.answers()[0]!;
    assert.equal(store.recordFact(fact("Notice period", "One month")), "conflict");
    const pending = store.answers()[0]!;
    assert.equal(memoryIssue(pending), "conflict");
    assert.equal(pending.answer, "Two weeks");
    assert.throws(() => store.answers({ action: "resolve", id, updated: 1, accept: true }));
    const approved = store.answers({ action: "resolve", id, updated: pending.updated, accept: true })[0]!;
    assert.equal(approved.answer, "One month");
    assert.equal(memoryIssue(approved), undefined);
    assert.throws(() => store.recordFact({ ...fact("Notice period", "Old"), source: "panel" }, memoryVersion(pending)));
    store.recordFact({ ...fact("Notice period", "Three weeks"), company: "example", lifetime: "30" });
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
        fields: { ...fields, source: { ...fields.source, reference: "Revised notes" } },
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
    const prefs = store.preferences();
    assert.throws(() => store.savePreferences({ ...prefs, upload: true }));
    assert.throws(() => store.savePreferences({ ...prefs, autonomy: "manual", background: true }));
    store.savePreferences({ ...prefs, autonomy: "manual", memory: "off", documents: { ...prefs.documents, pages: 1 } });
    assert.equal(store.permissions().learn, false);
    assert.equal(store.permissions().reuse, false);
    assert.equal(store.permissions().apply, false);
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
        report: { selection, strategy: "", title: role.title, claims: [], requirements: [], resume: "" },
        answers: [],
    });
    assert.equal(store.application(job.id)?.report.selection.pages, 1);
    const ids = new Set([job.id, "unknown"]);
    store.rememberPosting({
        id: "b".repeat(64),
        title: "Other",
        host: "example.org",
        employer: "Other",
        description: "Unrelated",
    });
    const summary = store.applications(ids);
    assert.deepEqual(
        summary.map(({ id, stale }) => [id, stale]),
        [[job.id, false]],
    );
    assert.deepEqual(store.applications(new Set()), []);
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
    assert.deepEqual(store.applications(ids), [{ ...summary[0], stale: true }]);
    assert.equal(store.applications().length, 2);
    assert.throws(() => store.saveApplication(job), /Profile changed/);
});

test("only the current job version can be edited, attached or reused for a letter", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const draft = localDraft({ file: "resume.txt", pages: ["Project: Cache\n- " + fields.statement] });
    store.stageImport(draft);
    assert.ok(store.confirmImport({ id: draft.id, revision: 0, details: {}, selected: [0] }).ok);
    const profile = store.read();
    const selection = newVersion(profile);
    const letter = {
        id: crypto.randomUUID(),
        context: "",
        target: { kind: "textarea" as const, label: "Cover letter", help: "", limit: 1000 },
        text: "First",
        passages: [],
        edited: false,
    };
    const job = store.saveApplication({
        id: "a".repeat(64),
        description: "Build APIs",
        employer: "Example",
        host: "example.org",
        report: { selection, strategy: "APIs", title: "Engineer", claims: [], requirements: [], resume: "" },
        answers: [],
        letter,
    });
    const edited = store.editLetter(job.id, letter.id, "Edited");
    assert.equal(edited?.letter?.text, "Edited");
    assert.equal(store.editLetter(job.id, letter.id, "Stale"), undefined);
    const point = profile.facts[0]!;
    const saved = store.saveVersion({
        ...job.report.selection,
        rewrites: [{ id: point.id, confirmedAt: point.confirmedAt!, text: "Added caching with a teammate." }],
    });
    assert.ok(saved);
    assert.equal(store.saveVersion(job.report.selection), null);
    const updated = store.application(job.id)!;
    assert.deepEqual(updated.report.selection, saved);
    assert.equal(store.deleteResume(saved.id, job.report.selection.version), "stale");
    assert.equal(store.deleteResume(saved.id, saved.version), "linked");
    assert.match(updated.report.resume, /Added caching with a teammate/);
    assert.equal(updated.letter, undefined);
    assert.equal(updated.revisions?.[0]?.text, "Edited");
    assert.equal(updated.revisions?.[0]?.parent, letter.id);
    assert.throws(() => store.saveApplication(job), /changed/);
    assert.deepEqual(
        store.documentMemory({ ...job, title: "Engineer" }).edits.map((r) => r.kind),
        ["resume", "letter"],
    );
    store.removeApplication(job.id);
    assert.deepEqual(store.documentMemory({ ...job, title: "Engineer" }).edits, []);
    assert.deepEqual(store.versions(), [saved, job.report.selection]);
});

test("authorization follows the wording while unlearned user text survives adaptation and reopening", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gh-revisions-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "career.sqlite");
    let store = openCareerStore(path);
    t.after(() => store.close());
    const draft = localDraft({ file: "resume.txt", pages: ["Project: Cache\n- Built PostgreSQL services."] });
    store.stageImport(draft);
    assert.ok(store.confirmImport({ id: draft.id, revision: 0, details: {}, selected: [0] }).ok);
    const profile = store.read();
    const selection = newVersion(profile);
    const content = resumeContent(selection, profile);
    const sources = content.claims[0]!.sources;
    const target = { kind: "textarea" as const, label: "Cover letter", help: "", limit: 1000 };
    const letter = { id: crypto.randomUUID(), target, context: "", text: "Draft", passages: [], edited: false };
    const job = store.saveApplication({
        id: "c".repeat(64),
        description: "Must use PostgreSQL",
        employer: "Example",
        host: "example.org",
        answers: [],
        letter,
        report: {
            ...content,
            title: "Engineer",
            strategy: "Database",
            requirements: [
                {
                    text: "Must use PostgreSQL",
                    required: true,
                    covered: true,
                    support: "direct",
                    question: "",
                    sources,
                },
            ],
        },
    });
    store.savePreferences({ ...store.preferences(), memory: "off" });
    const manual = store.editLetter(job.id, letter.id, "My wording")!.letter!;
    store.savePreferences({ ...store.preferences(), memory: "both" });
    const renamed = store.saveVersion({ ...job.report.selection, name: "Rename", pages: 1 });
    assert.ok(renamed);
    assert.equal(store.application(job.id)?.letter?.id, manual.id);
    assert.ok(store.application(job.id)?.report.requirements[0]?.covered);
    assert.ok(store.update({ revision: store.revision(), change: { action: "addExperience", fields: role } }).ok);
    const session = store.documentMemory(store.posting(job.id)!);
    assert.deepEqual(session.edits, []);
    store.commitLetter(
        job.id,
        manual.id,
        { ...letter, id: crypto.randomUUID(), target: { ...target, limit: 500 } },
        session,
    );
    store.close();
    store = openCareerStore(path);
    const current = store.application(job.id)!;
    assert.equal(current.revisions?.[1]?.text, "My wording");
    assert.equal(store.editLetter(job.id, manual.id, "Unapproved"), undefined);
    const { id, confirmedAt } = sources[0]!;
    assert.ok(
        store.saveVersion({ ...current.report.selection, rewrites: [{ id, confirmedAt, text: "Built services." }] }),
    );
    const next = store.application(job.id)!;
    assert.equal(next.letter, undefined);
    assert.equal(next.report.requirements[0]?.covered, null);
    assert.equal(next.report.requirements[0]?.support, "direct");
    assert.doesNotMatch(next.report.resume, /PostgreSQL/);
    assert.equal(next.revisions?.[1]?.text, "My wording");
});

test("scoped writing memory tracks only the retrieved version and follows revocation of its source", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const target = { kind: "textarea" as const, label: "Letter", help: "", limit: 1000 };
    const draft = { id: crypto.randomUUID(), target, context: "", text: "Draft", passages: [], edited: false };
    const save = (name: string, employer: string) =>
        store.saveApplication({
            id: name.repeat(64),
            description: "Role",
            employer,
            host: "example.org",
            answers: [],
            letter: { ...draft, id: crypto.randomUUID() },
            report: {
                selection: newVersion(store.read()),
                title: "Engineer",
                strategy: "",
                requirements: [],
                resume: "",
                claims: [],
            },
        });
    const a = save("a", "Example"),
        b = save("b", "Example"),
        c = save("c", "Elsewhere");
    const open = (id: string) => store.documentMemory(store.posting(id)!);
    store.editLetter(a.id, a.letter!.id, "One paragraph");
    const session = open(b.id);
    const edit = session.edits[0]!;
    assert.ok(edit.sameCompany && !edit.sameJob);
    session.decisions.push({ edit: edit.id, scope: "company", instruction: "Use one paragraph", lifetime: "always" });
    store.commitLetter(b.id, b.letter!.id, draft, session);
    const writing = open(b.id);
    assert.equal(writing.preferences.length, 1);
    assert.deepEqual(open(c.id).preferences, []);
    assert.deepEqual(store.answers(), []);
    writing.used.add(writing.preferences[0]!.id);
    store.savePreferences({ ...store.preferences(), memory: "learn" });
    assert.deepEqual(open(b.id).preferences, []);
    assert.equal(store.checkMemory(writing), false);
    assert.equal(store.writingPreferences(store.posting(b.id)!).length, 1);
    store.savePreferences({ ...store.preferences(), memory: "reuse" });
    assert.equal(open(b.id).preferences.length, 1);
    assert.deepEqual(open(b.id).edits, []);
    assert.equal(store.checkMemory(session), false);
    store.savePreferences({ ...store.preferences(), memory: "both" });
    assert.equal(store.forgetStyle(store.posting(c.id)!, writing.preferences[0]!.id), false);
    store.editLetter(c.id, c.letter!.id, "Unrelated");
    assert.ok(store.checkMemory(writing));
    const pending = open(b.id);
    pending.decisions.push({
        edit: pending.edits[0]!.id,
        scope: "shared",
        instruction: "Avoid jargon",
        lifetime: "always",
    });
    store.commitLetter(b.id, draft.id, { ...draft, id: crypto.randomUUID() }, pending);
    const shared = open(c.id);
    const style = shared.preferences[0]!;
    shared.used.add(style.id);
    assert.ok(store.forgetStyle(store.posting(c.id)!, style.id));
    assert.equal(store.checkMemory(shared), false);
    assert.ok(store.checkMemory(writing));
    store.removeApplication(a.id);
    assert.equal(store.checkMemory(writing), false);
    assert.deepEqual(open(b.id).preferences, []);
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
    const copy = store.saveVersion({ ...current, id: crypto.randomUUID(), version: 0 });
    assert.ok(copy);
    assert.equal(store.deleteResume(saved.id, saved.version), "stale");
    assert.deepEqual(store.versions(), [copy, current, saved]);
    assert.equal(store.deleteResume(current.id, current.version), "deleted");
    assert.deepEqual(store.versions(), [copy]);
    assert.equal(store.deleteResume(current.id, current.version), "stale");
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

test("unsupported and unversioned nonempty career databases stay untouched", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "career-version-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    for (const version of [0, 1, 12, 14, 15, careerSchemaVersion + 1]) {
        const file = join(directory, version + ".sqlite");
        const db = new DatabaseSync(file);
        db.exec("CREATE TABLE original(id INTEGER); INSERT INTO original VALUES (1); PRAGMA user_version=" + version);
        db.close();
        assert.throws(() => openCareerStore(file), /Unsupported career database version/);
        const check = new DatabaseSync(file, { readOnly: true });
        try {
            assert.equal(check.prepare("PRAGMA user_version").get()?.user_version, version);
            assert.equal(check.prepare("SELECT id FROM original").get()?.id, 1);
            assert.equal(check.prepare("SELECT count(*) AS total FROM sqlite_schema").get()?.total, 1);
        } finally {
            check.close();
        }
    }
});

test("contact validation preserves saved details and clearing persists across restarts", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "career-details-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, "career.sqlite");
    const store = openCareerStore(file);
    const contact = { city: "Chicago", postalCode: "01234" };
    store.saveDetails(contact);
    assert.throws(() => store.saveDetails({ city: "x".repeat(251) }));
    assert.throws(() => store.saveDetails({ unknown: "value" }));
    assert.deepEqual(store.readDetails(), contact);
    store.saveDetails({});
    store.close();
    const reopened = openCareerStore(file);
    t.after(reopened.close);
    assert.deepEqual(reopened.readDetails(), {});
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

test("stale and repeated fit removals leave unrelated highlights intact", (t) => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const profile = store.read();
    const version = { ...newVersion(profile), highlights: ["a", "b"] };
    const remove = (ids: string[]) =>
        applyChoices(
            version,
            profile,
            {
                order: classic.order,
                template: classic.template,
                edits: ids.map((id) => ({ id, text: null, reason: "Fit" })),
            },
            ids,
        ).highlights;
    assert.deepEqual(remove(["absent"]), ["a", "b"]);
    assert.deepEqual(remove(["a", "a"]), ["b"]);
});

test("transactions roll back synchronous writes when a callback returns deferred work", (t) => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const transaction = createTransaction(db);
    db.exec("CREATE TABLE edits (id INTEGER)");
    const write = () => db.exec("INSERT INTO edits VALUES (1)");
    assert.throws(() => {
        // @ts-expect-error A synchronous SQLite transaction cannot await a promise.
        transaction("BEGIN", () => {
            write();
            return Promise.resolve();
        });
    }, /synchronous work/);
    assert.throws(
        () =>
            transaction("BEGIN", () => {
                write();
                throw new Error("abort");
            }),
        /abort/,
    );
    transaction("BEGIN", write);
    assert.equal(db.prepare("SELECT * FROM edits").all().length, 1);
});
