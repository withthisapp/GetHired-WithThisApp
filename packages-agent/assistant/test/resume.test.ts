/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Resume Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { prioritize } from "../src/resume.ts";

test("resume selection keeps core work ahead of supporting claims and rejects unsupported impact", () => {
    const sources = ["Led planning", "Built storage APIs", "Built storage APIs", "Cut latency by 20%", "Unrelated"].map(
        (statement, i) => ({ id: String(i), title: "Engineer", statement, organization: null, start: "", end: "" }),
    );
    const choices = sources.map(({ id }) => ({
        id,
        fit: id === "1" ? ("core" as const) : ("supporting" as const),
        outcome: id === "3" ? "Cut latency by 20%" : "Improved reliability by 90%",
    }));
    const result = prioritize(sources, choices, [{ required: true, sources: sources.slice(0, 4) }], 5);
    assert.deepEqual(
        result.map((row) => [row.source.id, row.outcome]),
        [
            ["1", ""],
            ["3", "Cut latency by 20%"],
            ["0", ""],
        ],
    );
});
