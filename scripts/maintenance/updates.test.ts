/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Maintenance
 * @description Updates Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { eligibleVersion, outdatedEntries } from "./updates.ts";
test("choose the highest mature stable release within latest without downgrading", () => {
    const mature = "2026-01-01";
    const times = { "1.9.0": mature, "1.10.0": mature, "1.11.0-rc.1": mature, "1.11.0": "2026-01-03", "2.0.0": mature };
    const cutoff = Date.parse("2026-01-02");
    assert.equal(eligibleVersion("1.8.0", "1.11.0", times, cutoff), "1.10.0");
    assert.equal(eligibleVersion("1.10.0", "1.11.0", times, cutoff), undefined);
});

test("validate outdated entries before separating actions and package versions", () => {
    const action = { dependencyType: "githubAction", latest: "v6", current: "v5" };
    const preview = { dependencyType: "dependencies", latest: "1.2.0-beta.1" };
    const entries = { "actions/checkout": action, preview };
    assert.deepEqual(outdatedEntries(entries, true), [["actions/checkout", action]]);
    assert.deepEqual(outdatedEntries(entries, false), [["preview", preview]]);
    assert.equal(eligibleVersion("1.0.0", preview.latest, {}, 0), undefined);
    for (const broken of [
        null,
        {},
        { dependencyType: "dependencies" },
        { ...action, latest: [] },
        { ...action, wanted: 2 },
    ]) {
        assert.throws(() => outdatedEntries({ ...entries, broken }, true), /outdated entry for broken/);
    }
});
