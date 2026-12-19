/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Resume Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { lines } from "@get-hired/career-profile/layout";
import { compose, defaults } from "@get-hired/career-profile/resume";
import { prioritize, tailor } from "../src/resume.ts";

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

test("a one-page application keeps recent roles even when the model picks just one employer", () => {
    const roles = ["A", "B", "C"].map((organization, index) => ({
        id: crypto.randomUUID(),
        kind: "work" as const,
        title: "Engineer",
        organization,
        start: 2021 + index + "-01",
        end: index === 2 ? "present" : 2021 + index + "-12",
    }));
    const certificates = ["Other", "Requested"].map((title) => ({
        ...roles[0]!,
        id: crypto.randomUUID(),
        kind: "certification" as const,
        title,
    }));
    const tags = Array.from({ length: 15 }, (_, i) => ({
        id: crypto.randomUUID(),
        type: "technology" as const,
        category: "Group " + i,
        name: "Tool" + i,
        aliases: [],
        description: "",
    }));
    const fact = {
        id: crypto.randomUUID(),
        experienceId: roles[0]!.id,
        statement: "Built APIs",
        tags: tags.map(({ id }) => ({ tagId: id, origin: "user" as const, status: "accepted" as const })),
        source: { type: "personal" as const, reference: "" },
        status: "confirmed" as const,
        confirmedAt: "2025-01-01T00:00:00Z",
        createdAt: "",
        updatedAt: "",
    };
    const profile = { revision: 1, experiences: [...roles, ...certificates], tags, facts: [fact] };
    const { selection, resume } = tailor(
        profile,
        "Engineer",
        "Tool14 and Requested",
        [{ ...roles[0]!, id: fact.id, statement: fact.statement }],
        { ...defaults, pages: 1 },
    );
    const document = compose(selection, profile, {});
    assert.deepEqual(
        document.entries.map((e) => e.id),
        [...roles.toReversed(), certificates[1]!].map((e) => e.id),
    );
    assert.deepEqual(
        document.entries.flatMap((e) => e.bullets),
        [fact.statement],
    );
    assert.match(resume, /Engineer · C/);
    assert.ok(resume.indexOf("Engineer · C") < resume.indexOf("Engineer · A"));
    const sections = (data: typeof document) =>
        lines(data)
            .filter((l) => l.style === "section")
            .map((l) => l.text);
    assert.deepEqual(sections(document), ["Experience", "Technical Skills and Certifications"]);
    assert.equal(lines(document).filter((row) => row.text.startsWith("Requested")).length, 1);
    assert.deepEqual(sections(compose({ ...selection, skills: [] }, profile, {})), ["Experience", "Certifications"]);
    assert.deepEqual(sections(compose({ ...selection, compactSkills: false }, profile, {})), [
        "Experience",
        "Technical Skills",
        "Certifications",
    ]);
    const unrelated = tailor(profile, "Engineer", "Tool14", [], defaults);
    assert.deepEqual(sections(compose(unrelated.selection, profile, {})), ["Experience", "Technical Skills"]);
    assert.equal(document.skills.size, 1);
    assert.equal(selection.skills.length, 8);
    assert.equal(selection.skills[0], tags.at(-1)!.id);
});
