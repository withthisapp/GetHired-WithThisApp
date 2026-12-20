/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Report Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { compare, regressions, sampleCall, summarize, type BenchRow } from "./report.ts";

const field = {
    key: "email",
    kind: "text",
    required: true,
    detected: true,
    attempted: true,
    outcome: "verified",
} as const;
const missed = {
    ...field,
    key: "city",
    kind: "autocomplete",
    detected: false,
    attempted: false,
    outcome: "missed",
} as const;
const protectedField = { ...missed, key: "language", kind: "navigation", outcome: "protected" } as const;
const row: BenchRow = {
    mode: "live",
    id: "application",
    platform: "Lever",
    fields: [field, missed],
    submitted: 0,
    milliseconds: 100,
    requests: 1,
    features: { match: 1 },
    luna: { requests: 1, measured: 1, input: 120, cached: 20, written: 0, cost: 0.00001 },
};

test("an undetected field lowers coverage and fill rates while protected-only pages cannot count as successful forms", () => {
    const result = summarize([
        row,
        {
            ...row,
            id: "more",
            fields: [
                { ...field, key: "location", kind: "autocomplete" },
                { ...field, required: false },
            ],
            features: { option: 1 },
        },
        {
            ...row,
            id: "careers",
            platform: "Workday",
            fields: [protectedField],
            requests: 0,
            luna: undefined,
            features: {},
        },
    ]);
    const { overall, byPlatform, byKind } = result;
    assert.equal(overall.samples, 3);
    assert.equal(overall.forms, 2);
    assert.equal(overall.formSuccessRate, 1 / 2);
    assert.equal(overall.fillRate, 3 / 4);
    assert.equal(overall.requiredFillRate, 2 / 3);
    assert.equal(overall.verificationRate, 1);
    assert.equal(overall.protected, 1);
    assert.equal(byPlatform.Workday!.detectionRate, null);
    assert.equal(byPlatform.Workday!.formSuccessRate, null);
    assert.equal(byKind.autocomplete!.detectionRate, 1 / 2);
    assert.equal(byKind.autocomplete!.fillRate, 1 / 2);
    assert.ok(!("luna" in byKind.text!));
    assert.deepEqual(overall.luna.features, { match: 1, option: 1 });
    assert.equal(overall.luna.input, 240);
    assert.equal(overall.luna.cached, 40);
    assert.equal(overall.luna.requestsPerForm, 1);
    assert.equal(overall.luna.costPerForm, 0.00001);
    assert.equal(overall.luna.costPerVerified, 0.00002 / 3);
});

test("unknown charges invalidate averages and simulated requests cannot appear as real costs", () => {
    const unmeasured = { requests: 1, measured: 0, input: null, cached: null, written: null, cost: null };
    const partial = summarize([row, { ...row, id: "second", luna: unmeasured }]).overall.luna;
    assert.equal(partial.input, 120);
    assert.equal(partial.measured, 1);
    assert.equal(partial.cost, null);
    assert.equal(partial.costPerForm, null);
    assert.equal(partial.costPerVerified, null);
    const mock = { ...row, mode: "mock" as const };
    assert.equal(summarize([mock]).overall.luna.cost, null);
    assert.throws(() => summarize([mock, row]), /separately/);
});

const local: BenchRow = { ...row, mode: "local", requests: 0, features: {}, luna: undefined };
const city = { ...field, key: "city", kind: "autocomplete" };
const keys = new Map([
    ["private-id", "city"],
    ["fresh-id", "city"],
    ["existing-id", "email"],
]);

test("only the last accepted field decision gets credit, even across rescans, and a loss cancels the net gain", () => {
    const usage = row.luna!;
    const match = sampleCall(
        {
            feature: "match",
            outcome: "success",
            usage,
            decisions: [
                {
                    slot: "f0",
                    choice: "city",
                    confidence: 0.99,
                    reason: "accepted",
                    fieldIds: ["private-id", "unknown-id"],
                },
                { slot: "f1", choice: "email", reason: "accepted", fieldIds: ["existing-id"] },
            ],
        },
        keys,
    );
    const recovery = sampleCall(
        {
            feature: "option",
            outcome: "success",
            usage,
            decisions: [{ slot: "recovery", choice: "select_option", reason: "accepted", fieldIds: ["fresh-id"] }],
        },
        keys,
    );
    const improved = {
        ...row,
        fields: [field, city],
        calls: [match, recovery],
        requests: 2,
        features: { match: 1, batch: 1 },
        luna: { ...usage, cost: 0.00002, measured: 2, requests: 2, input: 240, cached: 40 },
    };
    const rows = [improved, { ...row, id: "other", calls: [match] }];
    const result = compare([local, { ...local, id: "other", fields: [field, city] }], rows, summarize(rows).overall);
    assert.deepEqual(result.comparison, {
        gained: ["application/city"],
        lost: ["other/city"],
        unattributed: [],
        additionalVerified: 0,
        requestsPerAdditional: null,
        costPerAdditional: null,
    });
    const [first, last] = result.rows[0]!.calls;
    assert.deepEqual(first!.verified, ["city", "email"]);
    assert.deepEqual(first!.gained, []);
    assert.equal(first!.costPerAdditional, null);
    assert.deepEqual(last!.gained, ["city"]);
    assert.equal(last!.costPerAdditional, usage.cost);
    assert.doesNotMatch(JSON.stringify(result), /fieldIds|private-id|unknown-id|fresh-id|existing-id/);
});

test("source approvals and rejected field choices cannot claim gains, and incomplete prices stay unknown", () => {
    const usage = { ...row.luna!, cost: null };
    const call = sampleCall(
        {
            feature: "match",
            outcome: "success",
            usage,
            decisions: [
                { slot: "f0", reason: "low_confidence", confidence: 0.3, fieldIds: ["private-id"] },
                { slot: "source0", reason: "accepted", choice: "profile_detail", fieldIds: ["private-id"] },
            ],
        },
        keys,
    );
    const live = { ...row, fields: [field, city], calls: [call], luna: usage };
    const result = compare([local], [live], summarize([live]).overall);
    assert.deepEqual(result.rows[0]!.calls[0]!.verified, []);
    assert.deepEqual(result.comparison.unattributed, ["application/city"]);
    assert.equal(result.comparison.additionalVerified, 1);
    assert.equal(result.comparison.requestsPerAdditional, 1);
    assert.equal(result.comparison.costPerAdditional, null);
    assert.equal(regressions([{ ...live, calls: [] }], {}).length, 1);
});

test("baselines allow only named misses and never authorize wrong writes, submission or model accounting gaps", () => {
    const mock = { ...row, mode: "mock" as const };
    const baseline = { "mock/application": { misses: ["city"], maxLuna: 1 } };
    assert.deepEqual(regressions([mock], baseline), []);
    assert.deepEqual(regressions([row], {}), []);
    assert.equal(
        regressions([{ ...mock, fields: [{ ...missed, key: "country", outcome: "rejected" }] }], baseline).length,
        1,
    );
    assert.equal(regressions([{ ...mock, mode: "local", fields: [field] }], {}).length, 1);
    assert.equal(
        regressions([{ ...mock, fields: [field] }], { "mock/application": { misses: [], maxLuna: 0 } }).length,
        1,
    );
    for (const source of [row, mock]) {
        const unsafe = { ...protectedField, outcome: "unsafe" as const };
        const wrong = { ...missed, outcome: "wrong" as const };
        const errors = regressions([{ ...source, fields: [wrong, unsafe], submitted: 1, features: {} }], baseline);
        assert.equal(errors.length, 4);
        assert.equal(regressions([{ ...source, requests: 2 }], baseline).length, 1);
    }
});
