/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Test
 * @description Discovery Test
 */

import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDiscovery } from "../src/main/discovery.ts";

test("listing and recursive searches respect each session's build folder consent", async t => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "discovery-")));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, "resume.json"), "{}");
    for (const dir of ["dist", "dist/.hidden", "dist/node_modules", "dist/cache"]) {
        mkdirSync(join(root, dir));
        writeFileSync(join(root, dir, "resume.yaml"), "work: []");
    }
    const session = (includeBuild?: boolean) =>
        createDiscovery(root, 8, [], new AbortController().signal, () => {}, includeBuild);
    const normal = session();
    const expanded = session(true);
    assert.deepEqual((await normal.list(0, 0)).items.map(i => i.path), ["resume.json"]);
    assert.ok((await expanded.list(0, 0)).items.some(i => i.path === "dist"));
    assert.deepEqual((await expanded.list(0, 0, "resume.yaml")).items.map(i => i.path), ["dist/resume.yaml"]);
    assert.deepEqual((await normal.list(0, 0, "resume.yaml")).items, []);
});
