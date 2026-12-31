/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Validation
 * @description Checks Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCycles, parseManifest, references } from "./boundaries.ts";
import { checkPins } from "./workflows.ts";

test("type-only edges and lazy imports participate in cycle detection", () => {
    const a = references("a.ts", 'import type {B} from "./b.ts"; export type C=import("./c.ts").C;');
    const b = references("b.ts", 'export const load = () => import("./a.ts");');
    assert.deepEqual(
        [...a],
        [
            ["./b.ts", true],
            ["./c.ts", true],
        ],
    );
    assert.equal(b.get("./a.ts"), false);
    const graph = new Map([
        ["./a.ts", new Set(a.keys())],
        ["./b.ts", new Set(b.keys())],
    ]);
    assert.throws(() => checkCycles(graph), /a\.ts -> .\/b\.ts -> .\/a\.ts/);
    graph.delete("./b.ts");
    checkCycles(graph);
});
test("runtime references take precedence over declarations", () => {
    const deps = references("index.ts", 'export {start} from "client";import type {Status} from "client";');
    assert.equal(deps.get("client"), false);
});
test("local actions and full SHAs are allowed, moving tags are rejected", () => {
    const workflow = (uses: string) => ({ jobs: { ci: { steps: [{ uses }] } } });
    checkPins("ci.yml", workflow("./.github/actions/setup"));
    checkPins("ci.yml", workflow("actions/checkout@" + "a".repeat(40)));
    assert.throws(() => checkPins("ci.yml", workflow("actions/checkout@v6")), /full commit SHA/);
});

test("dependency declarations require maps of version strings before import checks", () => {
    const parse = (values: unknown) => parseManifest("package.json", JSON.stringify(values));
    for (const key of ["dependencies", "devDependencies", "peerDependencies"]) {
        for (const value of [[], null, "demo", { demo: null }, { demo: 42 }, { demo: ["catalog:"] }]) {
            assert.throws(() => parse({ name: "example", [key]: value }), new RegExp("package.json.*" + key));
        }
    }
    const valid = { name: "example", dependencies: { demo: "workspace:*" }, devDependencies: { ts: "catalog:" } };
    assert.deepEqual(parse(valid), valid);
});
