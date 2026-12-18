/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Observer Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { WebContents } from "electron";
import { observePages } from "../src/main/observer.ts";

test("foreground and background share a read and only eligible stable postings start work", async (t) => {
    t.mock.timers.enable({ apis: ["Date", "setInterval"] });
    let active = true;
    let eligible = true;
    let reads = 0;
    let published = 0;
    const jobs: string[] = [];
    let description = "First";
    const contents = {
        getURL: () => "https://jobs.lever.co/company/job",
        isDestroyed: () => false,
        isLoadingMainFrame: () => false,
        async executeJavaScriptInIsolatedWorld() {
            reads++;
            return {
                kind: "ordinary",
                document: "one",
                posting: { description, title: "Engineer", employer: "Company" },
            };
        },
    } as unknown as WebContents;
    const watcher = observePages(
        () => (active ? contents : undefined),
        () => (eligible ? [{ tab: 1, contents }] : []),
        () => {
            published++;
        },
        (post) => {
            jobs.push(post.description);
            return true;
        },
        () => {},
    );
    t.after(watcher.close);
    const tick = async (ms: number) => {
        t.mock.timers.tick(ms);
        await Promise.resolve();
    };
    await tick(700);
    assert.equal(reads, 1);
    assert.equal(published, 1);
    assert.equal(jobs.length, 0);
    active = false;
    description = "Replacement";
    await tick(2100);
    assert.equal(jobs.length, 0);
    await tick(2100);
    await tick(2100);
    assert.deepEqual(jobs, ["Replacement"]);
    assert.equal(published, 1);
    description = "Withdrawn";
    await tick(2100);
    const pending = tick(2100);
    eligible = false;
    await pending;
    assert.deepEqual(jobs, ["Replacement"]);
});
