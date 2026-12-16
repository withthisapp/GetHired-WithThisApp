/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Test
 * @description Profile Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { confirmedTags, resumeEvidence } from "@get-hired/career-profile/evidence";
import { localDraft } from "@get-hired/career-profile/local";
import { reviewRows } from "@get-hired/career-profile/import";
import type { CareerChange } from "@get-hired/career-profile";
import { openCareerStore } from "../src/index.ts";

const role = { title: "Engineer", organization: "Example", start: "2021-08", end: "2023-10" };
const tech = (name: string) => ({ type: "technology" as const, name });
const skill = (name: string) => ({ type: "skill" as const, name });
const fields = {
    statement: "Paired with a teammate to add caching.", tags: [tech("Redis"), tech("redis"), skill("  Cache   design  "), tech("C++")],
    source: { type: "resume" as const, reference: "Private notes, page 2" },
};

test("only the current confirmed statement enters resume evidence, without private notes", t => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    function commit(change: CareerChange) {
        const result = store.update({ revision: store.read().revision, change });
        assert.ok(result.ok);
        return result.profile;
    }
    const experience = commit({ action: "addExperience", fields: role }).experiences[0];
    const experienceId = experience.id;
    const pending = commit({ action: "addFact", experienceId, fields });
    const id = pending.facts[0].id;
    const approve = { action: "reviewFact", id, status: "confirmed" } as const;
    assert.deepEqual(resumeEvidence(pending).experiences, []);
    assert.deepEqual(confirmedTags(pending), []);
    assert.deepEqual(pending.tags.map(t => t.name), ["Redis", "Cache design", "C++"]);
    const confirmed = commit(approve);
    assert.ok(confirmed.facts[0].confirmedAt);
    assert.deepEqual(resumeEvidence(confirmed).experiences, [
        { ...experience, facts: [{ id, statement: fields.statement }] },
    ]);
    commit({ action: "editExperience", id: experienceId, fields: role });
    const unchanged = commit({ action: "editFact", id, fields });
    assert.deepEqual(unchanged.facts, confirmed.facts);
    const retagged = commit({ action: "editFact", id, fields: { ...fields, tags: [tech("C++"), skill("Distributed systems")] } });
    assert.equal(retagged.facts[0].confirmedAt, confirmed.facts[0].confirmedAt);
    assert.deepEqual(resumeEvidence(retagged, skill("distributed  SYSTEMS")), resumeEvidence(retagged));
    assert.deepEqual(resumeEvidence(retagged, tech("Redis")).experiences, []);
    assert.deepEqual(resumeEvidence(retagged, tech("C")).experiences, []);
    const newSource = commit({ action: "editFact", id, fields: { ...fields,
        source: { ...fields.source, reference: "Revised notes" } } });
    assert.equal(newSource.facts[0].status, "unconfirmed");
    for (const status of ["disputed", "rejected"] as const) {
        const reviewed = commit({ action: "reviewFact", id, status });
        assert.equal(reviewed.facts[0].confirmedAt, null);
        assert.equal(resumeEvidence(reviewed).experiences.length, 0);
    }
    const prior = commit(approve);
    const edited = commit({ action: "editFact", id, fields: { ...fields, statement: "Designed the cache." } });
    assert.equal(edited.facts[0].status, "unconfirmed");
    assert.deepEqual(store.update({ revision: prior.revision, change: approve }), { ok: false, reason: "conflict" });
    assert.equal(resumeEvidence(store.read()).experiences.length, 0);
    commit(approve);
    const corrected = commit({ action: "editExperience", id: experienceId, fields: { ...role, title: "Intern" } });
    assert.equal(corrected.facts[0].confirmedAt, null);
    assert.deepEqual(commit({ action: "deleteExperience", id: experienceId }).facts, []);
});

test("invalid dates, missing owners, missing sources and injected approval cannot change the profile", t => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const created = store.update({ revision: 0, change: { action: "addExperience", fields: role } });
    assert.ok(created.ok);
    const experienceId = created.profile.experiences[0].id;
    const add = { action: "addFact", experienceId, fields };
    for (const change of [
        { action: "addExperience", fields: { ...role, end: "2010-12" } },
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

test("aliases resolve within a type and rejected suggestions stay excluded", t => {
    const store = openCareerStore(":memory:");
    t.after(store.close);
    function commit(change: CareerChange) {
        const result = store.update({ revision: store.read().revision, change });
        assert.ok(result.ok);
        return result.profile;
    }
    const experienceId = commit({ action: "addExperience", fields: role }).experiences[0].id;
    const first = commit({ action: "addFact", experienceId, fields });
    const id = first.facts[0].id;
    const tagId = first.tags[0].id;
    const edit = { action: "editTag" as const, id: tagId,
        fields: { ...tech("Redis"), aliases: ["Redis DB"], description: "Cache" } };
    commit(edit);
    const second = commit({ action: "addFact", experienceId, fields: { ...fields, tags: [tech("redis db"), skill("Redis")] } });
    assert.equal(second.facts[1].tags[0].tagId, tagId);
    assert.equal(second.tags.length, 4);
    const collision = store.update({ revision: second.revision, change: { ...edit, fields: { ...edit.fields, aliases: ["C++"] } } });
    assert.deepEqual(collision, { ok: false, reason: "duplicateTag" });
    assert.deepEqual(store.read(), second);
    const approved = commit({ action: "reviewFact", id, status: "confirmed" });
    assert.deepEqual(resumeEvidence(approved, tech("REDIS DB")), resumeEvidence(approved));
    assert.deepEqual(resumeEvidence(approved, skill("Redis")).experiences, []);
    const suggest = { action: "suggestTag", id, tag: skill("Redis") } as const;
    const proposed = commit(suggest);
    const proposal = proposed.facts[0].tags.at(-1)!;
    assert.equal(proposal.origin, "agent");
    assert.deepEqual(resumeEvidence(proposed, suggest.tag).experiences, []);
    commit({ action: "reviewTag", id, tagId: proposal.tagId, status: "rejected" });
    const again = commit(suggest);
    assert.equal(again.facts[0].tags.at(-1)?.status, "rejected");
    assert.deepEqual(resumeEvidence(again, suggest.tag).experiences, []);
    const accepted = commit({ action: "suggestTag", id, tag: skill("Caching") }).facts[0].tags.at(-1)!;
    const reviewed = commit({ action: "reviewTag", id, tagId: accepted.tagId, status: "accepted" });
    assert.deepEqual(resumeEvidence(reviewed, skill("Caching")), resumeEvidence(reviewed));
    commit({ action: "deleteTag", id: tagId });
    assert.ok(store.read().facts.every(f => !f.tags.some(t => t.tagId === tagId)));
});

test("legacy migration rolls back invalid data, preserves reviews and classifies shared keywords once", t => {
    const directory = mkdtempSync(join(tmpdir(), "career-migration-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const path = join(directory, "career.sqlite");
    const experienceId = crypto.randomUUID();
    const date = "2026-01-01T00:00:00.000Z";
    const original = {
        id: crypto.randomUUID(), experienceId, statement: fields.statement, source: fields.source,
        status: "confirmed", confirmedAt: date, createdAt: date, updatedAt: date,
    };
    const legacy = new DatabaseSync(path);
    legacy.exec("CREATE TABLE career (id INTEGER PRIMARY KEY, revision INTEGER, data TEXT)");
    legacy.exec("INSERT INTO career VALUES (1, 5, '{}')");
    legacy.close();
    assert.throws(() => openCareerStore(path));
    const repaired = new DatabaseSync(path);
    assert.equal(repaired.prepare("PRAGMA user_version").get()?.user_version, 0);
    assert.equal(repaired.prepare("SELECT data FROM career").get()?.data, "{}");
    repaired.prepare("UPDATE career SET data = ?").run(JSON.stringify({
        experiences: [{ ...role, id: experienceId }],
        facts: [{ ...original, category: "outcome" }, { ...original, id: crypto.randomUUID(), keywords: ["Redis"] },
            { ...original, id: crypto.randomUUID(), keywords: ["redis"] }],
    }));
    repaired.close();
    const store = openCareerStore(path);
    const imported = store.read();
    assert.equal(imported.revision, 5);
    assert.deepEqual(imported.facts[0], { ...original, tags: [] });
    assert.equal(imported.tags.length, 1);
    assert.equal(imported.tags[0].type, "unclassified");
    const updated = store.update({ revision: 5, change: { action: "editTag", id: imported.tags[0].id,
        fields: { ...tech("Redis"), aliases: ["Redis DB"], description: "" } } });
    assert.ok(updated.ok);
    store.close();
    const reopened = openCareerStore(path);
    t.after(reopened.close);
    const saved = reopened.read();
    assert.deepEqual(saved, updated.profile);
    assert.equal(resumeEvidence(saved, tech("redis db")).experiences[0].facts.length, 2);
});

test("v1 upgrade preserves career data and a repeated contact import cannot undo a clear", t => {
    const directory = mkdtempSync(join(tmpdir(), "career-details-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, "career.sqlite");
    const original = openCareerStore(file);
    const created = original.update({ revision: 0, change: { action: "addExperience", fields: role } });
    assert.ok(created.ok);
    original.close();
    const v1 = new DatabaseSync(file);
    v1.exec("DROP TABLE contact_details; DROP TABLE resume_review; PRAGMA user_version = 1");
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

test("review survives restart, protects concurrent edits, and only confirms selected evidence once", t => {
    const directory = mkdtempSync(join(tmpdir(), "resume-review-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, "career.sqlite");
    const draft = localDraft({ file: "Resume.pdf", pages: [
        "City: Seattle\nEngineer | Example | 2021-08 – 2023-10\n- Built a queue.\n- Private detail.\nSkills: Redis",
    ] });
    const original = openCareerStore(file);
    original.saveDetails({ city: "Denver" });
    original.stageImport(draft);
    assert.equal(original.read().experiences.length, 0);
    original.close();

    const store = openCareerStore(file);
    t.after(store.close);
    const pending = store.pendingImport()!;
    assert.equal(reviewRows(pending)[0].conflict, "Denver");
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
    assert.equal(saved.profile.tags[0].name, "Redis");
    assert.equal(saved.profile.facts.length, 1);
    assert.equal(saved.profile.facts[0].source.reference, "Resume.pdf · p. 1");
    assert.equal(resumeEvidence(saved.profile).experiences[0].facts[0].statement, "Built a queue.");
    assert.equal(store.confirmImport(current).ok, false);
    const repeat = store.stageImport({ ...draft, id: crypto.randomUUID() })!;
    assert.deepEqual(reviewRows(repeat).map(r => r.duplicate), [false, true, false, true]);
    assert.ok(store.discardImport(repeat.draft.id));
    assert.deepEqual(store.read(), saved.profile);
});
