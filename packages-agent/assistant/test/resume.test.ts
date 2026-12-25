/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Resume Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { compose, defaults, classic } from "@get-hired/career-profile/resume";
import { buildLetter, buildResume } from "../src/documents.ts";
import { evidenceLibrary } from "../src/evidence.ts";

const experience = {
    id: crypto.randomUUID(),
    kind: "work" as const,
    organization: "Example",
    title: "Engineer",
    start: "2021-01",
    end: "present",
};
function fact(statement: string) {
    return {
        id: crypto.randomUUID(),
        experienceId: experience.id,
        statement,
        tags: [],
        source: { type: "personal" as const, reference: "" },
        status: "confirmed" as const,
        confirmedAt: "2025-01-01T00:00:00Z",
        createdAt: "",
        updatedAt: "",
    };
}
const profile = {
    revision: 1,
    experiences: [experience],
    tags: [],
    facts: [
        ...Array.from({ length: 100 }, (_, i) => fact("Recorded inventory " + i)),
        { ...fact("Built wallet APIs for 50 clients"), starred: true as const },
    ],
};
const post = {
    id: "e".repeat(64),
    host: "example.org",
    title: "Engineer",
    description: "Build wallet APIs",
    employer: "Example",
};

test("the editor can reach late and untagged evidence, but cannot cite undisclosed facts or move a metric", () => {
    const lib = evidenceLibrary(profile, post.description);
    const first = lib.search({ term: "", offset: 0 });
    assert.equal(first.total, 101);
    assert.equal(first.items[0]?.starred, true);
    assert.throws(() => lib.resolve([100]));
    assert.equal(lib.search({ term: "", offset: 96 }).items.length, 5);
    const [last] = lib.search({ term: "inventory 99", offset: 0 }).items;
    assert.ok(last);
    const draft = {
        title: "Engineer",
        strategy: "Lead with APIs.",
        roles: [0],
        skills: [],
        order: classic.order,
        requirements: [
            { text: post.description, question: "", required: true, support: "direct" as const, sources: [0] },
        ],
        bullets: [{ source: 0, text: "Built wallet APIs serving 50 clients" }],
    };
    const context = { profile, post, preferences: defaults };
    const report = buildResume(draft, context, lib);
    assert.match(report.resume, /serving 50/);
    assert.equal(compose(report.selection, profile, {}).entries[0]?.bullets[0], draft.bullets[0]!.text);
    assert.equal(report.bullets[0]?.statement, profile.facts.at(-1)?.statement);
    assert.throws(() => buildResume({ ...draft, bullets: [{ source: 0, text: "Reached 99 clients" }] }, context, lib));
    assert.throws(() => buildResume({ ...draft, roles: [] }, context, lib));
    assert.throws(() =>
        buildResume({ ...draft, requirements: [{ ...draft.requirements[0]!, text: "Invented" }] }, context, lib),
    );
});
test("letters bind claims to their own passage and count paragraph breaks against the field limit", () => {
    const lib = evidenceLibrary(profile, post.description);
    lib.search({ term: "", offset: 0 });
    const target = { label: "Letter of Motivation", kind: "textarea" as const, help: "", limit: 1000 };
    const input = {
        passages: [
            { text: "Hello", sources: [] },
            { text: "x".repeat(993), sources: [0] },
        ],
    };
    assert.equal(buildLetter(input, lib, target, "").text.length, 1000);
    assert.throws(
        () => buildLetter({ ...input, passages: [...input.passages, { text: "!", sources: [] }] }, lib, target, ""),
        /Shorten/,
    );
    assert.throws(
        () =>
            buildLetter(
                {
                    passages: [
                        { text: "Built APIs", sources: [0] },
                        { text: "Served 50 clients", sources: [1] },
                    ],
                },
                lib,
                target,
                "",
            ),
        /metric/,
    );
});
