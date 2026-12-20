/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Updates Test
 */

import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { UpdateState } from "@get-hired/browser-core";
import { createPool } from "../src/main/pool.ts";
import { createUpdates } from "../src/main/updates.ts";

test("a beta must be selected, downloaded and confirmed with an idle queue before installation", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "desktop-updates-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    let installed = 0;
    const pool = createPool(() => {}, 2, true);
    t.after(pool.close);
    let state!: UpdateState;
    const updater = {
        channel: "latest",
        autoDownload: true,
        autoInstallOnAppQuit: true,
        allowPrerelease: true,
        allowDowngrade: true,
        async checkForUpdates() {
            return { isUpdateAvailable: true, updateInfo: { version: "1.1.0-beta.1" } };
        },
        async downloadUpdate() {
            return [];
        },
        quitAndInstall() {
            installed++;
        },
    };
    const start = () =>
        createUpdates(root, { version: "1.0.0", build: 1 }, updater, pool, (next) => {
            state = next;
        });
    const first = start();
    await first.run({ action: "check" });
    assert.equal(state.phase, "current");
    await first.run({ action: "automatic", enabled: false });
    await first.run({ action: "channel", channel: "beta" });
    const service = start();
    assert.equal(service.automatic, false);
    await service.run({ action: "check" });
    assert.equal(updater.allowDowngrade || updater.autoDownload || updater.autoInstallOnAppQuit, false);
    assert.equal(updater.allowPrerelease, true);
    await service.run({ action: "install" });
    await service.run({ action: "download" });
    const queued = pool.run({ label: "Queued", priority: 1 }, async () => {});
    await service.run({ action: "install" });
    assert.equal(installed, 0);
    pool.cancel(pool.snapshot().items[0]!.id);
    await assert.rejects(queued, /cancelled/);

    const blocked = join(root, "update-backups");
    writeFileSync(blocked, "Unavailable");
    await service.run({ action: "install" });
    assert.equal(state.phase, "ready");
    assert.equal(pool.accepting(), true);
    unlinkSync(blocked);
    await service.run({ action: "install" });
    assert.equal(installed, 1);
    assert.equal(state.phase, "installing");
    const manual = () => pool.run({ label: "Manual", priority: 1 }, async () => "done");
    await assert.rejects(manual(), /cancelled/);
    assert.equal(pool.snapshot().items.length, 1);

    // A native updater may wait for the operating system and report an error later.
    service.failed();
    assert.equal(state.phase, "error");
    assert.equal(pool.snapshot().paused, true);
    pool.pause(false);
    assert.equal(await manual(), "done");
});
