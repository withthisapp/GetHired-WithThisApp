/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Test
 * @description Resume Selection Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { newVersion } from "@get-hired/career-profile/resume";
import { editVersion, entrySelection } from "../src/resume/selection.ts";

test("moving an experience keeps its chosen highlights and wording until it is deselected", () => {
    const rewrites = [{ id: "chosen", confirmedAt: "2026-01-01T00:00:00Z", text: "Edited text" }];
    const draft = {
        ...newVersion({ revision: 0, experiences: [], facts: [], tags: [] }),
        entries: ["first", "second"],
        highlights: ["chosen", "other"],
        rewrites,
    };
    const bullets = ["chosen", "omitted"];
    const moved = editVersion(draft, entrySelection(draft, ["second", "first"], "first", bullets));
    assert.deepEqual(moved, { ...draft, entries: ["second", "first"] });
    const removed = editVersion(moved, entrySelection(moved, ["second"], "first", bullets));
    assert.deepEqual(removed.highlights, ["other"]);
    assert.deepEqual(removed.rewrites, []);
});
