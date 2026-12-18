/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Accounts Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { accountScope, openAccounts } from "../src/main/accounts.ts";

test("credentials are bound to the exact host, port and Workday tenant", () => {
    const a = accountScope("https://a.wd5.myworkdayjobs.com/en-US/External/login");
    assert.equal(a, accountScope("https://a.wd5.myworkdayjobs.com/External/job/1"));
    assert.notEqual(a, accountScope("https://a.wd5.myworkdayjobs.com/Internal/login"));
    assert.notEqual(a, accountScope("https://b.wd5.myworkdayjobs.com/External/login"));
    assert.notEqual(a, accountScope("https://a.wd5.myworkdayjobs.com:8443/External/login"));
    assert.equal(accountScope("https://wd5.myworkdayjobs.com/login"), "");
    assert.throws(() => accountScope("http://jobs.example/login"));
    assert.throws(() => accountScope("https://jobs.example@other.example/login"));
});

test("account replacement revokes auto sign-in and locked storage never overwrites a saved credential", async (t) => {
    let locked = false;
    const store = openAccounts(":memory:", {
        isAsyncEncryptionAvailable: async () => !locked,
        encryptStringAsync: async (input) => Buffer.from(input),
        decryptStringAsync: async (bytes) => ({ result: bytes.toString() }),
    });
    t.after(store.close);
    const scope = "https://jobs.example";
    const save = { action: "save", scope, email: "one@example.test", password: "test" } as const;
    assert.ok((await store.save(save, "https://other.example")).error);
    const { accounts } = await store.save(save, scope);
    const { id } = accounts![0]!;
    assert.equal(accounts![0]!.automatic, false);
    await store.save({ action: "automatic", id, enabled: true });
    assert.equal(store.get(id).automatic, true);
    await assert.rejects(store.unlock({ ...store.get(id), scope: "https://other.example" }));
    locked = true;
    assert.ok((await store.save({ ...save, id, password: "new" })).error);
    await assert.rejects(store.unlock(store.get(id)));
    locked = false;
    assert.equal(await store.unlock(store.get(id)), "test");
    await store.save({ ...save, id, password: "replacement" });
    assert.equal(store.get(id).automatic, false);
    assert.equal(await store.unlock(store.get(id)), "replacement");
});
