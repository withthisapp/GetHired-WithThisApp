/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Test
 * @description Job Observer Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Result } from "@get-hired/agent-assistant";
import { createJobObserver } from "../src/application/job-observer.ts";

test("a late load cannot replace a newer revision of the same job, and failures can retry", async () => {
    const posting = { id: "job", title: "Engineer", employer: "Example", host: "example.org", description: "new" };
    let resolveFirst!: (result: Result) => void;
    const first = new Promise<Result>((resolve) => {
        resolveFirst = resolve;
    });
    const accepted: string[] = [];
    const errors: string[] = [];
    let loads = 0;
    const observe = createJobObserver({
        tab: 1,
        url: "https://example.org/job",
        signal: new AbortController().signal,
        linked: new Map(),
        applying: new Set(),
        paused: new Set(),
        opening: { current: undefined },
        selected: { current: { id: "" } },
        async run(request) {
            if (request.action === "detect") {
                return {
                    kind: "context",
                    posting,
                    jobs: [{ ...posting, stale: true }],
                    revision: request.version === 1 ? 1 : 2,
                    automatic: false,
                };
            }
            assert.equal(request.action, "load");
            loads++;
            if (loads === 1) {
                return first;
            }
            if (loads === 2) {
                return { kind: "error", message: "temporarily unavailable" };
            }
            return { kind: "expired", posting };
        },
        update() {},
        accept(result) {
            if (result.kind === "expired") {
                accepted.push(result.posting.description);
            }
        },
        fail(message) {
            errors.push(message);
        },
    });
    const page = { kind: "application", document: "document", scope: "example.org" } as const;
    const slow = observe({ ...page, version: 1 });
    await Promise.resolve();
    assert.equal(loads, 1);
    await observe({ ...page, version: 2 });
    assert.equal(errors.length, 1);
    await observe({ ...page, version: 3 });
    resolveFirst({ kind: "expired", posting: { ...posting, description: "old" } });
    await slow;
    assert.deepEqual(accepted, ["new"]);
});
