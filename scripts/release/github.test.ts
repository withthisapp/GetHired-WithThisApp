/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Github Test
 */

import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { canPromote, publish } from "./github.ts";

const version = { version: "1.10.0", build: 9 };
test("only the current stable version can advance Latest", () => {
    assert.ok(canPromote(version, version, "v1.9.9"));
    assert.ok(!canPromote(version, version, "v2.0.0"));
    assert.ok(!canPromote(version, { ...version, build: 10 }));
    const beta = { ...version, version: "1.10.0-beta.2" };
    assert.ok(!canPromote(beta, beta));
});

test("a failed release resumes verified uploads and a published retry performs no writes", async (t) => {
    const path = fileURLToPath(import.meta.url);
    const bytes = readFileSync(path);
    const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
    const assets = ["one.zip", "two.zip"].map((name) => ({ name, path, digest, size: bytes.length }));
    const options = {
        ...version,
        source: "org/client",
        destination: "org/client",
        sha: "a".repeat(40),
        sourceToken: "test",
        releaseToken: "test",
        notes: "Release",
    };
    let ref: string | undefined;
    let draft: { draft: boolean; assets: object[] } | undefined;
    let uploads = 0;
    let writes = 0;
    t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
        const url = new URL(input);
        const route = url.pathname.slice("/repos/org/client".length);
        const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
        if (init.method !== "GET") {
            writes++;
        }
        const missing = () => new Response(null, { status: 404 });
        if (route === "") {
            return Response.json({ visibility: "public" });
        }
        if (route === "/git/refs") {
            ref = body.sha;
            return Response.json({});
        }
        if (route.startsWith("/git/ref/")) {
            return ref ? Response.json({ object: { sha: ref } }) : missing();
        }
        if (route === "/releases" && !body) {
            return Response.json(draft ? [draft] : []);
        }
        if (route === "/releases") {
            draft = { ...body, id: 1, assets: [] };
            return Response.json(draft);
        }
        if (route === "/releases/1/assets") {
            if (++uploads === 2) {
                return new Response(null, { status: 502 });
            }
            draft!.assets.push({
                id: uploads,
                name: url.searchParams.get("name"),
                state: "uploaded",
                size: bytes.length,
                digest,
            });
            return Response.json({});
        }
        if (route === "/releases/latest") {
            return missing();
        }
        if (route.startsWith("/contents/")) {
            return Response.json({ content: Buffer.from(JSON.stringify(version)).toString("base64") });
        }
        if (route === "/releases/1") {
            if (body) {
                assert.equal(body.make_latest, "true");
                draft!.draft = body.draft;
            }
            return Response.json(draft);
        }
        throw new Error(route);
    });
    await assert.rejects(publish(options, assets), /502/);
    assert.equal(draft!.draft, true);
    const beforeRetry = writes;
    for (const id of [undefined, "1", -1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1, 1]) {
        draft!.assets.push({ name: "two.zip", id, state: "starter" });
        await assert.rejects(publish(options, assets), /Unexpected draft or assets/);
        assert.equal(writes, beforeRetry);
        draft!.assets.pop();
    }
    assert.equal(await publish(options, assets), "published as Latest");
    assert.equal(uploads, 3);
    const previous = writes;
    assert.equal(await publish(options, assets), "already published");
    ref = "b".repeat(40);
    await assert.rejects(publish(options, assets), /another commit/);
    assert.equal(writes, previous);
});
