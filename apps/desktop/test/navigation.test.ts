/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Navigation Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { WebContents } from "electron";
import type { Field } from "@get-hired/career-application";
import { openCareerStore } from "@get-hired/career-storage";
import { createNavigation } from "../src/main/application/navigation.ts";
import { createPool } from "../src/main/pool.ts";
import type { Preparation } from "../src/main/preparation.ts";

test("an approved step covers remaining fields and address changes but never new questions or a stale page", async (t) => {
    let action = "fill_fields";
    const requests = t.mock.method(globalThis, "fetch", async () =>
        Response.json({
            answers: [
                { name: "action", type: "choice", choice: action, confidence: 0.99 },
                { name: "stage", type: "predicate", probability: 0.99 },
            ],
        }),
    );
    const store = openCareerStore(":memory:");
    t.after(store.close);
    const pool = createPool(() => {});
    t.after(pool.close);
    const snapshot = { document: "one", kind: "application", signedIn: false };
    const prepare = { snapshot: () => snapshot } as unknown as Preparation;
    const navigate = createNavigation(
        pool,
        prepare,
        async () => "fixture",
        () => {},
        new WeakMap(),
    );
    const field = (label: string, kind = "text"): Field => ({
        label,
        id: crypto.randomUUID(),
        kind,
        options: [],
        autocomplete: "",
    });
    const country = field("Country", "select");
    const scan = {
        step: "current",
        token: "first",
        guest: false,
        final: false,
        add: [],
        fields: [field("Why this company?"), country],
    };
    let replace = false;
    const page = {
        getURL: () => "https://example.org/apply",
        isLoadingMainFrame: () => false,
        async executeJavaScriptInIsolatedWorld() {
            const result = { ...scan };
            if (replace) {
                scan.token = "replaced";
            }
            return result;
        },
    } as unknown as WebContents;
    const plan = (job = false) =>
        navigate({ action: "plan", token: scan.token, job }, page, store, new AbortController(), () => {});
    const first = await plan();
    assert.ok(first.kind === "plan" && first.answer);
    for (const remaining of [country, field("State", "select"), field("City")]) {
        scan.fields = [remaining];
        scan.token = remaining.id;
        const result = await plan();
        assert.ok(result.kind === "plan" && result.action === "fill_fields" && !result.answer);
    }
    assert.equal(requests.mock.callCount(), 1);
    scan.fields.push(field("City"));
    await plan();
    assert.equal(requests.mock.callCount(), 2);
    scan.fields.push(field("Why this role?"));
    action = "wait_for_user";
    const refused = await plan();
    assert.ok(refused.kind === "plan" && refused.action === "wait_for_user");
    action = "fill_fields";
    await plan();
    assert.equal(requests.mock.callCount(), 4);
    scan.guest = true;
    await plan();
    scan.final = true;
    await plan();
    snapshot.document = "two";
    await plan();
    const linked = await plan(true);
    assert.ok(linked.kind === "plan" && linked.prepare && linked.answer);
    assert.equal(requests.mock.callCount(), 8);
    replace = true;
    await assert.rejects(plan(true), /page or field changed/);
    assert.equal(requests.mock.callCount(), 8);
});
