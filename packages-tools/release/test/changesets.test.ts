/**
 * @author GetHired Contributors
 * @package Tools Release
 * @namespace Test
 * @description Changesets Test
 */

import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { apply, history, planRelease, preview } from "../src/changesets.ts";
import { readVersion } from "../src/version.ts";

const target = "apps/desktop";
function setup(t: TestContext, ledgerEnding = "\n") {
    const root = mkdtempSync(join(tmpdir(), "release-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dir = join(root, target, ".changeset/history/2025-Q4");
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, ".changeset"));
    const manifest = join(root, target, "version.json");
    writeFileSync(manifest, '{"version":"1.0.0","build":1}');
    writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 1.0.0\n\nInitial release\n");
    writeFileSync(
        join(dir, "ledger.yaml"),
        "1.0.0: {previousVersion: 0.0.0, build: 1, bump: major, digests: {}}" + ledgerEnding,
    );
    function note(id: string, bump: string) {
        writeFileSync(join(root, ".changeset", id + ".md"), "---\napps/desktop: " + bump + "\n---\n\n" + id);
    }
    return { root, manifest, note, dir };
}

test("appending within a quarter preserves the version chain with or without a final newline", (t) => {
    const date = new Date("2025-12-01T00:00:00Z");
    for (const ending of ["", "\n", "\r\n"]) {
        const { root, note } = setup(t, ending);
        note("first", "patch");
        apply(root, () => planRelease(root, target, "", date)!.writes);
        assert.deepEqual([...history(root, target).versions.keys()], ["1.0.0", "1.0.1"]);
        assert.equal(planRelease(root, target, "", date), undefined);
    }
});

test("release history requires a digest mapping even for a version with no intents", (t) => {
    const { root, dir } = setup(t);
    for (const digests of [
        "null",
        "0",
        "1",
        "[]",
        "false",
        '"text"',
        "!!set {a, b}",
        "!!omap [a: 1]",
        "!!timestamp 2026-12-30",
    ]) {
        writeFileSync(
            join(dir, "ledger.yaml"),
            "1.0.0: {previousVersion: 0.0.0, build: 1, bump: major, digests: " + digests + "}",
        );
        assert.throws(() => history(root, target), /Broken release history at 1\.0\.0/);
    }
});

test("a second YAML document cannot be planned into a single-quarter ledger", (t) => {
    const { root, note } = setup(t, "\n...\n");
    note("first", "patch");
    assert.throws(() => planRelease(root, target, "", new Date("2025-12-01T00:00:00Z")), { code: "MULTIPLE_DOCS" });
});

test("preview stays read-only, a batch advances once, and a beta can be promoted across quarters", (t) => {
    const { root, note } = setup(t);
    note("one", "patch");
    note("two", "minor");
    const plan = () => planRelease(root, target, "beta", new Date("2026-03-31T23:59:59Z"))!;
    assert.deepEqual(preview(root, plan).next, { version: "1.1.0-beta.1", build: 2 });
    assert.equal(existsSync(join(root, ".changeset/.release-apply")), false);
    apply(root, () => plan().writes);
    assert.equal(planRelease(root, target), undefined);
    apply(root, () => planRelease(root, target, "stable", new Date("2026-04-01T00:00:00Z"))!.writes);
    const { versions } = history(root, target);
    assert.equal(versions.get("1.1.0")?.build, 3);
    assert.match(versions.get("1.1.0")!.notes, /one[\s\S]*two/);
    note("one", "major");
    assert.throws(() => planRelease(root, target), /reused/);
});

test("a failed write resumes only its original batch and refuses a conflicting edit", (t) => {
    const { root, note, manifest } = setup(t);
    note("first", "minor");
    const plan = () => planRelease(root, target)!.writes;
    const blocker = join(root, ".changeset/.release-apply/next.tmp");
    mkdirSync(blocker, { recursive: true });
    assert.throws(() => apply(root, plan), /directory/i);
    rmSync(blocker, { recursive: true });
    assert.throws(() => preview(root, plan), /Interrupted/);
    note("later", "patch");
    note("first", "major");
    assert.throws(() => apply(root, plan), /changed/);
    note("first", "minor");
    writeFileSync(manifest, JSON.stringify({ version: "1.1.0", build: 2 }, null, 2) + "\n");
    assert.equal(apply(root, plan), "recovered");
    assert.deepEqual(readVersion(manifest), { version: "1.1.0", build: 2 });
    assert.deepEqual(Object.keys(planRelease(root, target)!.entry.digests), ["later"]);
});
