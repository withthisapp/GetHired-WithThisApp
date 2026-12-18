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
    let available = false;
    let fail = false;
    const value = { apiKey: "synthetic-test-only" };
    let serialized = "";
    const save = { action: "save", input: value };
    const read = { action: "read" };
    const settings = createSettingsStore(dir, {
        isAsyncEncryptionAvailable: async () => available,
        async encryptStringAsync(input) {
            serialized = input;
            if (fail) {
                throw new Error(value.apiKey);
            }
            return Buffer.from("encrypted fixture");
        },
        async decryptStringAsync() {
            return { result: JSON.stringify({ ...value, model: "old-user-selection" }) };
        },
    });

    assert.deepEqual(await settings(save), { state: "unavailable" });
    assert.deepEqual(await readdir(dir), []);
    available = true;
    assert.equal((await settings({ action: "save", input: { model: "example" } })).state, "error");
    assert.equal((await settings({ action: "save", input: { ...value, model: "another-model" } })).state, "error");
    assert.deepEqual(await settings(save), { state: "configured" });
    assert.deepEqual(JSON.parse(serialized), value);
    assert.deepEqual(await settings(read), { state: "configured" });
    assert.equal(await settings.getKey(), value.apiKey);
    available = false;
    assert.equal(await settings.getKey(), undefined);
    assert.deepEqual(await settings(read), { state: "locked" });
    assert.deepEqual(await settings(save), { state: "locked" });
    available = true;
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
