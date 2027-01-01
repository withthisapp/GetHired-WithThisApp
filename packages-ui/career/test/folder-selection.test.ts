/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Test
 * @description Folder Selection Test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { folderCharacters } from "@get-hired/career-profile/import";
import { selection, suggested, type Scan } from "../src/folder/selection.ts";

test("local suggestions skip reviewed and oversized candidates while manual edits still respect import limits", () => {
    const candidate = (file: string, text: string, reviewed = false) => ({
        doc: { file, pages: [text] },
        hash: file,
        score: 1,
        reviewed,
    });
    const scan: Scan = {
        remaining: 0,
        skipped: [],
        duplicates: 0,
        candidates: [
            candidate("reviewed.txt", "old", true),
            candidate("resume.json", "x".repeat(folderCharacters - 1)),
            candidate("notes.txt", "more"),
            candidate("cv.txt", "y"),
        ],
    };
    assert.deepEqual(suggested(scan, 2), [1, 3]);
    assert.deepEqual(suggested(scan, 1), [1]);
    assert.equal(selection(scan, [1, 3], 2).valid, true);
    assert.equal(selection(scan, [1, 2], 2).valid, false);
    assert.equal(selection(scan, [1, 3], 1).valid, false);
    scan.candidates[3]!.doc.pages = [" "];
    assert.equal(selection(scan, [1, 3], 2).valid, false);
});
