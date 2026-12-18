/**
 * @author GetHired Contributors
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

test("listing and recursive searches respect each session's build folder consent", async (t) => {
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
    assert.deepEqual(
        (await normal.list(0, 0)).items.map((i) => i.path),
        ["resume.json"],
    );
    assert.ok((await expanded.list(0, 0)).items.some((i) => i.path === "dist"));
    assert.deepEqual(
        (await expanded.list(0, 0, "resume.yaml")).items.map((i) => i.path),
        ["dist/resume.yaml"],
    );
    assert.deepEqual((await normal.list(0, 0, "resume.yaml")).items, []);
});

test("automatic reads accept only the requested files and share at most eight distinct texts across turns", async (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "discovery-")));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (let i = 0; i < 10; i++) {
        writeFileSync(join(root, i + ".txt"), String(i));
    }
    const controller = new AbortController();
    const session = createDiscovery(root, 12, [], controller.signal, (event) => {
        if (event.kind !== "extract") {
            return;
        }
        const { ticket, files } = event;
        const documents = files.map(({ file }) => ({ file, pages: [file === "1.txt" ? "0.txt" : file] }));
        assert.equal(session.answer({ ticket: "stale", documents }), false);
        assert.equal(session.answer({ ticket, documents: [{ file: "outside.txt", pages: ["Unexpected"] }] }), false);
        assert.ok(session.answer({ ticket, documents }));
        assert.equal(session.answer({ ticket, documents }), false);
    });
    const { items } = await session.list(0, 0);
    const ids = items.sort((a, b) => a.path.localeCompare(b.path)).map((item) => item.id);
    const first = await session.readDocuments(ids.slice(0, 4));
    assert.equal(first.remainingFiles, 5);
    const last = await session.readDocuments(ids.slice(3));
    assert.equal(last.remainingFiles, 0);
    assert.deepEqual(
        [...first.approved, ...last.approved].map((result) => result.doc.file),
        ["0.txt", "2.txt", "3.txt", "4.txt", "5.txt", "6.txt", "7.txt", "8.txt"],
    );
    assert.deepEqual((await session.readDocuments(ids)).approved, []);
});
