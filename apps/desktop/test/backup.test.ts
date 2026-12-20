/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Backup Test
 */

import { strict as assert } from "node:assert";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { prepareProfile } from "../src/main/backup.ts";

test("upgrade rotates committed WAL snapshots and abandoned copies only after an exclusive, successful trial", (t) => {
    const root = mkdtempSync(join(tmpdir(), "update-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const file = join(root, "career.sqlite");
    openCareerStore(file).close();
    const live = new DatabaseSync(file);
    try {
        live.exec("PRAGMA journal_mode=WAL; INSERT INTO contact_details VALUES (1, '{}')");
        prepareProfile(root, "1.0.0");
        const backups = join(root, "update-backups");
        const [snapshot] = readdirSync(backups);
        assert.ok(snapshot);
        const copy = new DatabaseSync(join(backups, snapshot, "career.sqlite"), { readOnly: true });
        try {
            assert.equal(copy.prepare("SELECT data FROM contact_details").get()?.data, "{}");
        } finally {
            copy.close();
        }
        const lock = new DatabaseSync(join(root, "update-backups.lock"));
        try {
            lock.exec("BEGIN EXCLUSIVE");
            const pending = mkdtempSync(join(backups, ".pending-"));
            copyFileSync(join(backups, snapshot, "career.sqlite"), join(pending, "migration.sqlite"));
            assert.throws(() => prepareProfile(root, "2.0.0"), /locked/);
        } finally {
            lock.close();
        }
        const retained = readdirSync(backups);
        assert.equal(retained.length, 2);
        const version = live.prepare("PRAGMA user_version").get()!.user_version;
        live.exec("PRAGMA user_version=9999");
        assert.throws(() => prepareProfile(root, "2.0.0"));
        assert.deepEqual(readdirSync(backups), retained);
        assert.equal(live.prepare("PRAGMA user_version").get()?.user_version, 9999);
        live.exec("PRAGMA user_version=" + String(version) + "; DELETE FROM contact_details");
        prepareProfile(root, "2.0.0");
        const rotated = readdirSync(backups);
        assert.equal(rotated.length, 1);
        assert.match(rotated[0]!, /^snapshot-/);
        assert.ok(!retained.includes(rotated[0]!));
        const latest = new DatabaseSync(join(backups, rotated[0]!, "career.sqlite"), { readOnly: true });
        try {
            assert.equal(latest.prepare("SELECT data FROM contact_details").get(), undefined);
        } finally {
            latest.close();
        }
    } finally {
        live.close();
    }
});
