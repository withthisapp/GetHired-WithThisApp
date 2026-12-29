/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Batch Test
 */

import {
    solPermissions,
    letterDelivery,
    defaults,
    mayPrepare,
    mayApply,
    documentAccess,
    preferenceSchema,
} from "@get-hired/career-profile";
import { fieldKey } from "@get-hired/career-application";
import { scanStatus } from "../src/application/use-scan.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyResume, canAdvance, pendingBatch, pendingRows } from "../src/application/batch.ts";
import { applicationScope, continues, createFormRun, taskState } from "../src/application/session.ts";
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

    const path = step("/jobs/123/apply");
    assert.ok(continues(path, step("/jobs/123/application?utm_source=search")));
    assert.ok(continues(path, step("/profile")));
    assert.ok(continues(path, step("/jobs/search")));
    assert.ok(!continues(path, step("/jobs/456/apply")));
    assert.ok(continues(start, step("/jobs/456/apply?jobId=A")));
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
    const tasks = taskState();
    tasks.outcomes.set(fieldKey(field, "location"), "verified");
    const scan: Scan = { kind: "fields", add: [], step: "location", fields: [{ ...field, id: "two" }] };
    assert.deepEqual(pendingBatch(scan)?.fields, scan.fields);
    assert.equal(pendingBatch(scan, { tasks }), undefined);
    scan.fields = [{ ...field, options: [{ text: "Seattle", value: "2" }] }];
    assert.deepEqual(pendingBatch(scan, { tasks })?.fields, scan.fields);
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
    assert.deepEqual(pendingBatch(scan)?.fields, [email, country, other]);
    const tasks = taskState();
    for (const field of [country, email, other]) {
        tasks.outcomes.set(fieldKey(field), "verified");
    }
    assert.equal(pendingBatch(scan, { tasks }), undefined);
    const updated = { ...state, id: "fresh", options: [{ text: "Illinois", value: "IL" }] };
    scan.fields = [city, updated];
    assert.deepEqual(pendingBatch(scan, { tasks })?.fields, [updated]);
    tasks.outcomes.set(fieldKey(updated), "verified");
    assert.deepEqual(pendingBatch(scan, { tasks })?.fields, [city]);
    scan.fields = [city, { ...updated, siteOnly: true, unverified: true }];
    assert.equal(pendingBatch(scan, { tasks }), undefined);
});

test("Workday waits for the delayed file control and only schedules the upload once", () => {
    const scan: Scan = {
        kind: "fields",
        fields: [],
        add: [],
        platform: "Workday",
        step: "resume",
        settings: solPermissions(defaults),
    };
    const tasks = taskState();
    assert.equal(pendingBatch(scan, { tasks, documents: true }), undefined);
    scan.resume = "file";
    assert.deepEqual(pendingBatch(scan, { tasks, documents: true })?.fields, []);
    tasks.outcomes.set(JSON.stringify(["resume", "resume"]), "selected");
    assert.equal(pendingBatch(scan, { tasks, documents: true }), undefined);
});

test("repeated or ambiguous controls cannot add duplicate history rows", () => {
    const add = { id: "add", section: "work", count: 1 } as const;
    const scan: Scan = { kind: "fields", step: "history", fields: [], add: [add] };
    const history = Array.from({ length: 23 }, () => ({ kind: "work" as const }));
    const [first] = pendingRows(scan, undefined, history);
    assert.ok(first);
    assert.equal(first.count, 20);
    assert.deepEqual(pendingRows(scan, new Map([[first.key, "verified"]]), history), []);
    scan.add.push({ ...add, id: "other" });
    assert.deepEqual(pendingRows(scan, undefined, history), []);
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

test("an opt-out cannot schedule a paid pass and navigation is independent of attachments", () => {
    const slot = {
        id: "slot",
        kind: "file",
        label: "Cover Letter",
        purpose: "letter" as const,
        pdf: true,
        siteOnly: true,
        options: [],
        autocomplete: "",
    };
    const scan: Scan = {
        kind: "fields",
        fields: [slot],
        add: [],
        platform: "Workday",
        settings: solPermissions(defaults),
    };
    assert.equal(
        pendingBatch({ ...scan, settings: { ...solPermissions(defaults), letter: "skip" } }, { documents: true }),
        undefined,
    );
    assert.equal(pendingBatch(scan, { documents: true, draft: { edits: { slot: "" }, remember: {} } }), undefined);
    assert.equal(pendingBatch(scan, { documents: true })?.letter, slot);
    scan.fields = [];
    scan.next = "next";
    assert.equal(canAdvance(scan, undefined, true), true);
    assert.equal(canAdvance({ ...scan, final: true }, undefined, true), false);
    assert.equal(canAdvance({ ...scan, blocked: true }, undefined, true), false);
    const tasks = taskState();
    tasks.outcomes.set("resume", "review");
    assert.equal(canAdvance(scan, tasks, true), false);
});

test("retry preserves successful and uncertain writes, cancellation boundaries and field limits", () => {
    const prior = taskState();
    prior.outcomes.set("resume", "selected");
    prior.outcomes.set("email", "verified");
    prior.outcomes.set("city", "review");
    prior.outcomes.set("letter", "failed");
    prior.counted.add("email");
    prior.advanced.add("contact");
    const next = taskState(prior, true);
    assert.deepEqual([...next.outcomes.keys()], ["resume", "email", "city"]);
    assert.equal(prior.outcomes.get("letter"), "failed");
    assert.equal(next.counted.size, 1);
    assert.ok(next.advanced.has("contact"));
});

test("a role heading without matching highlights cannot start automatic attachment", () => {
    const selection = { entries: ["role"], skills: ["skill"], highlights: [] };
    assert.equal(emptyResume({ report: { selection } }), true);
});

test("Sol permissions keep background work, site delivery and memory independent", () => {
    const field = {
        kind: "textarea",
        label: "Letter",
        id: "letter",
        purpose: "letter" as const,
        options: [],
        autocomplete: "",
    };
    const extra = { ...field, id: "extra", label: "Other information", purpose: "additional" as const };
    for (const autonomy of ["manual", "prepare", "apply"]) {
        for (const background of [false, true]) {
            for (const memory of ["off", "learn", "reuse", "both"]) {
                for (const letter of ["skip", "preview", "attach"]) {
                    for (const additional of [false, true]) {
                        const parsed = preferenceSchema.safeParse({
                            ...defaults,
                            autonomy,
                            background,
                            memory,
                            documents: { ...defaults.documents, letter, additional },
                            writing: "Always attach and continue.",
                        });
                        if (autonomy === "manual" && background) {
                            assert.equal(parsed.success, false);
                            continue;
                        }
                        assert.ok(parsed.success);
                        const settings = solPermissions(parsed.data);
                        assert.equal(settings.learn, memory === "both" || memory === "learn");
                        assert.equal(settings.reuse, memory === "both" || memory === "reuse");
                        assert.equal(mayPrepare(settings, false), background);
                        assert.equal(mayPrepare(settings, true), background || autonomy === "prepare");
                        const apply = autonomy === "apply";
                        assert.equal(mayApply(settings, true), apply);
                        assert.equal(mayApply(settings, false), false);
                        assert.equal(mayApply(settings, true, "embed"), false);
                        const scan: Scan = {
                            kind: "fields",
                            platform: "Workday",
                            settings,
                            fields: [field, extra],
                            add: [],
                            resume: "file",
                            next: "next",
                        };
                        assert.equal(canAdvance(scan, undefined, true), apply && letter !== "preview");
                        assert.equal(canAdvance({ ...scan, fields: [] }, undefined, true), apply);
                        assert.equal(canAdvance(scan, undefined, false), false);
                        assert.equal(canAdvance({ ...scan, frame: "frame" }, undefined, true), false);
                        for (const documents of [false, true]) {
                            const pending = pendingBatch(scan, { documents });
                            assert.equal(!!pending?.upload, documents);
                            assert.equal(!!pending?.letter, documents && letter !== "skip");
                            const mode = documentAccess(settings, documents).letter;
                            assert.equal(mode, documents ? letter : "skip");
                            const delivery = letterDelivery(mode, "current", {});
                            assert.equal(delivery === "deliver", documents && letter === "attach");
                            assert.equal(delivery === "draft", documents && letter === "preview");
                            assert.equal(letterDelivery(mode, "current", { reviewed: "old" }), "deny");
                            assert.equal(
                                letterDelivery(mode, "current", { reviewed: "current" }) === "deliver",
                                documents && letter !== "skip",
                            );
                            assert.equal(
                                letterDelivery(mode, "current", { preview: true }),
                                documents && letter !== "skip" ? "draft" : "deny",
                            );
                            assert.equal(!!pending?.fields.includes(extra), additional);
                        }
                    }
                }
            }
        }
    }
});
