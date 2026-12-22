/**
 * @author GetHired Contributors
 * @package Agent Settings
 * @namespace Test
 * @description Store Test
 */

import { strict as assert } from "node:assert";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createSettingsStore } from "../src/store.ts";

test("locked storage never falls back to plaintext or overwrites the previous settings", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "byok-test-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    let checks = 0;
    let available = false;
    let fail = false;
    const value = { apiKey: "synthetic-test-only" };
    let serialized = "";
    const save = { action: "save", input: value };
    const read = { action: "read" };
    const settings = createSettingsStore(dir, {
        async isAsyncEncryptionAvailable() {
            checks++;
            return available;
        },
        async encryptStringAsync(input) {
            if (fail) {
                throw new Error(value.apiKey);
            }
            serialized = input;
            return Buffer.from("encrypted fixture");
        },
        async decryptStringAsync() {
            return { result: serialized };
        },
    });

    assert.deepEqual(await settings(read), { state: "empty" });
    assert.equal(await settings.getKey(), undefined);
    assert.equal(checks, 0);
    assert.deepEqual(await settings(save), { state: "unavailable" });
    assert.deepEqual(await readdir(dir), []);
    available = true;
    assert.equal((await settings({ action: "save", input: { model: "example" } })).state, "error");
    assert.equal((await settings({ action: "save", input: { ...value, model: "another-model" } })).state, "error");
    assert.deepEqual(await settings(save), { state: "configured" });
    assert.deepEqual(JSON.parse(serialized), value);
    const before = checks;
    assert.deepEqual(await settings(read), { state: "configured" });
    assert.equal(checks, before);
    assert.deepEqual(await Promise.all([settings.getKey(), settings.getKey()]), [value.apiKey, value.apiKey]);
    assert.equal(checks, before + 1);
    available = false;
    assert.equal(await settings.getKey(), undefined);
    const blocked = checks;
    assert.deepEqual(await settings(read), { state: "locked" });
    assert.equal(await settings.getKey(), undefined);
    assert.deepEqual(await settings({ action: "session", input: { apiKey: "temporary" } }), { state: "session" });
    assert.deepEqual(await settings(read), { state: "session" });
    assert.equal(await settings.getKey(), "temporary");
    assert.deepEqual(await settings({ action: "endSession" }), { state: "locked" });
    assert.equal(await settings.getKey(), undefined);
    assert.equal(checks, blocked);
    assert.deepEqual(await settings(save), { state: "locked" });
    available = true;
    assert.deepEqual(await settings({ action: "retry" }), { state: "configured" });
    assert.equal(await settings.getKey(), value.apiKey);
    serialized = JSON.stringify({ ...value, model: "unsupported" });
    assert.equal(await settings.getKey(), undefined);
    assert.deepEqual(await settings(read), { state: "locked" });
    serialized = JSON.stringify(value);
    assert.deepEqual(await settings({ action: "retry" }), { state: "configured" });
    fail = true;
    assert.deepEqual(await settings({ action: "save", input: { ...value, apiKey: "replacement" } }), {
        state: "error",
        reason: "storage",
    });
    assert.equal(await readFile(join(dir, "openai.enc"), "utf8"), "encrypted fixture");
    assert.deepEqual(await settings(read), { state: "configured" });
    available = false;
    await settings({ action: "remove" });
    assert.deepEqual(await readdir(dir), []);
});
