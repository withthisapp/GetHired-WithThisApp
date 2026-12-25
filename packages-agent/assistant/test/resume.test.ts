/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Resume Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { defaults } from "@get-hired/career-profile";
import { newVersion, checkedVersion, compose, classic } from "@get-hired/career-profile/resume";
import { assessment, editorTurn, reviseLines } from "../src/editor.ts";
import { buildLetter, buildResume, resumeReview, reviewEvidence } from "../src/documents.ts";
import { supportedNumbers, createResearch, researchSessions } from "../src/evidence.ts";

const browse = { queries: [], roles: [], ids: [], offset: 0 };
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
    const lib = createResearch(profile, post.description).open();
    const first = lib.search(browse);
    assert.equal(first.total, 101);
    assert.equal(first.items[0]?.starred, true);
    assert.throws(() => lib.resolve([100]));
    assert.equal(lib.search({ ...browse, offset: 96 }).items.length, 5);
    const [last] = lib.search({ ...browse, queries: ["inventory 99"] }).items;
    assert.match(last!.statement, /inventory 99/);
    const draft = {
        title: "Engineer",
        strategy: "Lead with APIs.",
        roles: [0],
        skills: [],
        headings: [],
        order: classic.order,
        requirements: [
            { text: post.description, question: "", required: true, support: "direct" as const, sources: [0] },
        ],
        bullets: [{ sources: [0], text: "Built wallet APIs serving 50 clients" }],
    };
    const context = { profile, post, preferences: defaults };
    const report = buildResume(draft, context, lib);
    assert.equal(report.requirements[0]?.covered, null);
    const packet = reviewEvidence(lib, report.claims, report.requirements);
    assert.equal("covered" in packet.requirements[0]!, false);
    assert.equal(packet.sources.length, 1);
    assert.deepEqual(packet.claims[0]?.sources, packet.requirements[0]?.sources);
    assert.match(report.resume, /serving 50/);
    assert.equal(compose(report.selection, profile, {}).entries[0]?.bullets[0], draft.bullets[0]!.text);
    assert.equal(report.claims[0]?.sources[0]?.statement, profile.facts.at(-1)?.statement);
    assert.throws(() =>
        buildResume({ ...draft, bullets: [{ sources: [0], text: "Reached 99 clients" }] }, context, lib),
    );
    assert.throws(() => buildResume({ ...draft, roles: [] }, context, lib));
    assert.throws(
        () => buildResume({ ...draft, bullets: [{ sources: [0], text: "Served 50M clients" }] }, context, lib),
        /quantity/,
    );
    const combined = buildResume(
        { ...draft, bullets: [{ sources: [0, 1], text: "Built APIs and recorded inventory" }] },
        context,
        lib,
    );
    assert.deepEqual(
        combined.claims[0]?.sources.map((s) => s.id),
        lib.resolve([0, 1]).map((s) => s.id),
    );
    assert.equal(combined.selection.rewrites?.[0]?.supporting?.[0]?.id, lib.resolve([1])[0]!.id);
    const target = { kind: "textarea" as const, label: "Letter", limit: 500, help: "" };
    const passages = [
        { text: "Dear Team 42,", sources: [] },
        { text: "Served 50 clients", sources: [0] },
    ];
    assert.match(buildLetter({ passages }, lib, target, "", { ...post, employer: "Team 42" }).text, /42/);
    assert.throws(
        () => buildLetter({ passages: [{ text: "Served 50M clients", sources: [0] }] }, lib, target, "", post),
        /metric/,
    );
    assert.throws(() =>
        buildResume({ ...draft, requirements: [{ ...draft.requirements[0]!, text: "Invented" }] }, context, lib),
    );
});
test("letters bind claims to their own passage and count paragraph breaks against the field limit", () => {
    const lib = createResearch(profile, post.description).open();
    lib.search(browse);
    const target = { label: "Letter of Motivation", kind: "textarea" as const, help: "", limit: 1000 };
    const input = {
        passages: [
            { text: "Hello", sources: [] },
            { text: "x".repeat(993), sources: [0] },
        ],
    };
    assert.equal(buildLetter(input, lib, target, "", post).text.length, 1000);
    assert.throws(
        () =>
            buildLetter({ ...input, passages: [...input.passages, { text: "!", sources: [] }] }, lib, target, "", post),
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
                post,
            ),
        /metric/,
    );
});

test("default selections stay valid without limiting the evidence library", () => {
    for (const count of [3, 301, 501]) {
        const data = {
            ...profile,
            experiences: [{ ...experience, kind: "project" as const }],
            facts: Array.from({ length: count }, (_, i) => fact("Test project fact " + i)),
        };
        const selection = checkedVersion(newVersion(data), data);
        assert.equal(selection.highlights.length, 2);
        assert.equal(compose(selection, data, {}).entries[0]?.bullets.length, 2);
        assert.equal(createResearch(data, "").open().search(browse).total, count);
    }
});
test("a citation binds magnitude and units, including separated scale suffixes", () => {
    for (const text of ["10M clients", "10 M clients", "11 clients", "10%", "10 million clients"]) {
        assert.equal(supportedNumbers(text, "10 clients"), false);
    }
    assert.equal(supportedNumbers("10 hours", "10 minutes"), false);
    assert.ok(supportedNumbers("10 minutes", "Saved 10 minutes"));
});

test("research follows the job and profile revision while citations stay local to the receiving task", () => {
    const sessions = researchSessions();
    const job = sessions.forJob(profile, post);
    const resume = job.open();
    const found = resume.search({ ...browse, queries: ["inventory 89", "wallet"] });
    assert.ok(found.items.some((i) => i.starred));
    const id = found.items.find((i) => i.statement.endsWith(" 89"))!.id;
    const letter = sessions.forJob(profile, post).open();
    const first = letter.initial();
    assert.ok(first.previous.includes(id));
    assert.equal(first.searches.length, 1);
    assert.throws(() => letter.resolve([id]), /disclosed/);
    letter.search({ ...browse, ids: [id] });
    assert.deepEqual(letter.resolve([id]), resume.resolve([id]));
    assert.deepEqual(job.open().initial(resume.resolve([id])).items[0]?.id, id);
    const form = job.open("inventory 89");
    assert.equal(form.catalog[0]?.id, id);
    assert.throws(() => form.resolve([id]));
    assert.deepEqual(
        sessions
            .forJob(profile, { ...post, id: "other" })
            .open()
            .initial().previous,
        [],
    );
    sessions.forget(post.id);
    assert.notEqual(sessions.forJob(profile, post), job);
    assert.deepEqual(sessions.forJob({ ...profile, revision: 2, facts: [] }, post).open().catalog, []);
});

test("batched role filters and concept search cannot authorize an unconfirmed fact or a made-up ID", async () => {
    const other = { ...experience, id: crypto.randomUUID(), title: "Designer" };
    const data = {
        ...profile,
        experiences: [experience, other],
        facts: [
            fact("Reduced latency"),
            { ...fact("Reviewed workflows"), experienceId: other.id },
            { ...fact("Unverified result"), status: "unconfirmed" as const, confirmedAt: null },
        ],
    };
    const research = createResearch(data, post.description);
    const lib = research.open();
    const item = lib.search({ ...browse, roles: [1] }).items[0]!;
    assert.equal(item.statement, "Reviewed workflows");
    assert.equal(lib.catalog.length, 2);
    let checks = 0;
    const task = {
        budget: () => ({ checksLeft: 2 }),
        async invoke() {
            checks++;
            return [item.id, 101, item.id];
        },
    } as unknown as Parameters<typeof lib.semantic>[0];
    for (const view of [lib, research.open()]) {
        const result = await view.semantic(task, "usability", 0);
        assert.deepEqual(
            result.items?.map((i) => i.id),
            [item.id],
        );
        assert.throws(() => view.resolve([101]));
    }
    assert.equal(checks, 1);
});

test("even after spending every earlier turn on research the editor can still create and review a draft", () => {
    assert.deepEqual(editorTurn([], true, 1).actions, ["create_document"]);
    const rejected = {
        review: {
            blockers: [{ line: 0, passage: "Led the launch", correction: "Wrong source" }],
            covered: [],
            suggestions: [],
        },
    };
    assert.ok(editorTurn([rejected], true, 1).actions?.includes("edit_document"));
    assert.deepEqual(
        editorTurn(
            [{ review: { blockers: [], suggestions: ["Consider another example"], covered: [0] } }, rejected],
            true,
            1,
        ).actions,
        [],
    );
    assert.deepEqual(editorTurn([rejected], false, 0).actions, []);
});

test("bounds belong to their own cited quantities and all invalid passages are reported together", () => {
    for (const pair of [
        ["100+", "at least 100"],
        ["100 or more", "≥100"],
        ["over 50", " > 50"],
        ["≤10 minutes", "up to 10 minutes"],
        ["about $5M", "~$5 M"],
        ["under 2%", "less than 2%"],
    ]) {
        assert.ok(supportedNumbers(pair[0]!, pair[1]!));
    }
    for (const pair of [
        ["more than 100", "100+"],
        ["50", "50+"],
        ["50+", "50"],
        ["under 5%", "at most 5%"],
        ["20%", "about 20%"],
        ["at least 10", "no more than 10"],
        ["$50M+", "more than $50M"],
    ]) {
        assert.equal(supportedNumbers(pair[0]!, pair[1]!), false);
    }
    assert.equal(supportedNumbers("10 million", "10", "million users"), false);
    const lib = createResearch({ ...profile, facts: [fact("Served 100+ clients across 50+ markets")] }, "").open();
    lib.initial();
    const target = { label: "Cover letter", kind: "textarea" as const, limit: 500, help: "" };
    const passages = [
        { text: "Hello", sources: [] },
        { text: "Served more than 100 clients", sources: [0] },
        { text: "Reached more than 50 markets", sources: [0] },
    ];
    assert.throws(() => buildLetter({ passages }, lib, target, "", post), /lines 1, 2/);
    const valid = passages.map((p) => ({ ...p, text: p.text.replace("more than", "at least") }));
    assert.match(buildLetter({ passages: valid }, lib, target, "", post).text, /at least 50/);
});

test("review follows the visible section order while edits and shared results keep their own IDs", () => {
    const project = { ...experience, kind: "project" as const, id: crypto.randomUUID(), title: "Wallet project" };
    const data = {
        ...profile,
        experiences: [experience, project],
        facts: [
            fact("Maintained 99.95% availability"),
            { ...fact("Set a 99.95% target for wallet APIs"), experienceId: project.id },
        ],
    };
    const lib = createResearch(data, post.description).open();
    const initial = lib.initial();
    assert.deepEqual(initial.sharedValues, { "99.95%": [0, 1] });
    const idForRole = (role: number) => initial.items.find((i) => i.role === role)!.id;
    const draft = {
        title: "Engineer",
        strategy: "Lead with the project.",
        roles: [0, 1],
        skills: [],
        headings: [],
        order: ["project" as const, ...classic.order.filter((kind) => kind !== "project")],
        requirements: [
            {
                text: post.description,
                question: "",
                required: true,
                support: "direct" as const,
                sources: [idForRole(1)],
            },
        ],
        bullets: [
            { text: "Maintained 99.95% availability", sources: [idForRole(0)] },
            { text: "Set a target for wallet APIs", sources: [idForRole(1)] },
        ],
    };
    const context = { profile: data, post, preferences: defaults };
    const report = buildResume(draft, context, lib);
    const review = resumeReview(data, report, lib);
    assert.deepEqual(
        review.outline.filter((i) => typeof i === "number"),
        [1, 0],
    );
    assert.equal(report.claims[0]!.wording, review.claims[1]!.wording);
    assert.equal(review.claims[1]!.line, 1);
    assert.deepEqual(review.claims[1]!.sources, [idForRole(1)]);

    const fixed = {
        ...context,
        preferences: { ...defaults, documents: { ...defaults.documents, sectionOrder: "fixed" as const } },
    };
    const ordered = buildResume(draft, fixed, lib);
    assert.deepEqual(ordered.selection.design?.order, classic.order);
    assert.equal(ordered.claims[0]!.sources[0]!.kind, "work");
    assert.ok(ordered.resume.indexOf("Experience") < ordered.resume.indexOf("Projects"));
    const { order, ...content } = draft;
    const projectOnly = buildResume({ ...content, roles: [1], bullets: [draft.bullets[1]!] }, fixed, lib);
    assert.match(projectOnly.resume, /^Projects/);
    assert.deepEqual(report.selection.design?.order, order);
    assert.throws(
        () =>
            buildResume(
                { ...draft, bullets: [{ text: "Maintained over 99.95% availability", sources: [idForRole(0)] }] },
                context,
                lib,
            ),
        /lines 0/,
    );
});

test("a review cannot skip a line and a batch uses only distinct parent positions", () => {
    const original = ["one", "two", "three"];
    const check = assessment(original);
    const review = { document: [], suggestions: [], covered: [] };
    assert.throws(() => check.parse({ ...review, lines: { 0: "omit", 2: "revise" } }));
    assert.throws(() => check.parse({ ...review, lines: { 0: null, 1: null, 2: " " } }));
    check.parse({ ...review, lines: { 0: "omit", 1: null, 2: "revise" } });
    const apply = (items: string[], index: number, text: string) => items.toSpliced(index, 1, ...(text ? [text] : []));
    const changes = [
        { line: 0, text: "" },
        { line: 2, text: "revised" },
    ];
    assert.deepEqual(reviseLines(original, 3, changes, apply), ["two", "revised"]);
    assert.throws(() => reviseLines(original, 3, [...changes, ...changes], apply));
    assert.throws(() => reviseLines(original, 3, [...changes, { line: 3, text: "unknown" }], apply));
    assert.deepEqual(original, ["one", "two", "three"]);
});
