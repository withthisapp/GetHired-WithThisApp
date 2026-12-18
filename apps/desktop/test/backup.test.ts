/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Backup Test
 */

import { strict as assert } from "node:assert";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openCareerStore } from "@get-hired/career-storage";
import { prepareProfile } from "../src/main/backup.ts";

test("upgrade snapshots committed WAL data and keeps the previous backup if the incoming schema is unsupported", (t) => {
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
        live.exec("PRAGMA user_version=9999");
        assert.throws(() => prepareProfile(root, "2.0.0"));
        assert.deepEqual(readdirSync(backups), [snapshot]);
        assert.equal(live.prepare("PRAGMA user_version").get()?.user_version, 9999);
    } finally {
        live.close();
    }
});
