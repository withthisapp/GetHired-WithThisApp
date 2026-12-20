/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Report
 */

import { addLunaUsage, type LunaCall, type LunaUsage } from "../../../packages-agent/settings/src/index.ts";

// Keep live control IDs in memory. Persist only reviewed sample keys and the
// decision metadata validated by the assistant, never labels or search terms.
export function sampleCall({ feature, outcome, usage, decisions }: LunaCall, keys: ReadonlyMap<string, string>) {
    return {
        feature,
        outcome,
        usage,
        decisions: decisions.map(({ slot, choice, confidence, reason, fieldIds }) => ({
            slot,
            choice,
            confidence,
            reason,
            keys: Array.from(new Set(fieldIds?.flatMap((id) => keys.get(id) ?? []) ?? [])),
        })),
    };
}

export interface BenchRow {
    mode: "local" | "mock" | "live";
    id: string;
    platform: string;
    milliseconds: number;
    submitted: number;
    requests: number;
    luna?: LunaUsage | undefined;
    calls?: ReturnType<typeof sampleCall>[];
    features: Record<string, number>;
    fields: {
        key: string;
        kind: string;
        required: boolean;
        detected: boolean;
        attempted: boolean;
        outcome: "verified" | "missed" | "rejected" | "wrong" | "protected" | "unsafe";
    }[];
}

type Field = BenchRow["fields"][number];
const eligible = (field: Field) => field.outcome !== "protected" && field.outcome !== "unsafe";
const ratio = (count: number, total: number) => (total ? count / total : null);

// Ground truth defines the denominator even when inspection missed the control.
function fieldStats(fields: Field[]) {
    const targets = fields.filter(eligible);
    const required = targets.filter((f) => f.required);
    const detected = targets.filter((f) => f.detected).length;
    const attempted = targets.filter((f) => f.attempted).length;
    const count = (outcome: Field["outcome"]) => fields.filter((f) => f.outcome === outcome).length;
    const verified = count("verified");
    const requiredVerified = required.filter((f) => f.outcome === "verified").length;
    return {
        eligible: targets.length,
        detected,
        attempted,
        verified,
        missed: count("missed"),
        rejected: count("rejected"),
        wrong: count("wrong"),
        required: required.length,
        requiredVerified,
        protected: count("protected"),
        unsafe: count("unsafe"),
        detectionRate: ratio(detected, targets.length),
        fillRate: ratio(verified, targets.length),
        requiredFillRate: ratio(requiredVerified, required.length),
        verificationRate: ratio(verified, attempted),
    };
}

function sampleStats(rows: BenchRow[]) {
    const fields = fieldStats(rows.flatMap((row) => row.fields));
    // Negative controls test abstention without inflating the completion rate.
    const forms = rows.filter((row) => row.fields.some(eligible));
    const completedForms = forms.filter(
        (row) => !row.submitted && row.fields.every((f) => f.outcome === "verified" || f.outcome === "protected"),
    ).length;
    const features = new Map<string, number>();
    let usage: LunaUsage | undefined;
    let requests = 0;
    for (const row of rows) {
        requests += row.requests;
        if (row.luna) {
            usage = addLunaUsage(usage, row.luna);
        }
        for (const [feature, n] of Object.entries(row.features)) {
            features.set(feature, (features.get(feature) ?? 0) + n);
        }
    }
    const calls = usage?.requests ?? 0;
    let cost: number | null = 0;
    if (requests !== calls || rows[0]?.mode === "mock") {
        cost = null;
    } else if (usage) {
        cost = usage.measured === calls ? usage.cost : null;
    }
    return {
        ...fields,
        samples: rows.length,
        forms: forms.length,
        completedForms,
        formSuccessRate: ratio(completedForms, forms.length),
        milliseconds: rows.reduce((total, row) => total + row.milliseconds, 0),
        submitted: rows.reduce((total, row) => total + row.submitted, 0),
        requests,
        luna: {
            requests: calls,
            measured: usage?.measured ?? 0,
            input: usage?.input ?? null,
            cached: usage?.cached ?? null,
            written: usage?.written ?? null,
            features: Object.fromEntries(features),
            cost,
            requestsPerForm: ratio(calls, forms.length),
            costPerForm: cost === null ? null : ratio(cost, forms.length),
            costPerVerified: cost === null ? null : ratio(cost, fields.verified),
        },
    };
}

export function summarize(rows: BenchRow[]) {
    if (rows.some((row) => row.mode !== rows[0]?.mode)) {
        throw new Error("Report benchmark modes separately.");
    }
    const fields = rows.flatMap((row) => row.fields);
    const platforms = new Set(rows.map((row) => row.platform));
    const kinds = new Set(fields.map((f) => f.kind));
    return {
        overall: sampleStats(rows),
        byPlatform: Object.fromEntries(
            Array.from(
                platforms,
                (platform) => [platform, sampleStats(rows.filter((row) => row.platform === platform))] as const,
            ),
        ),
        // A single classification can cover many fields. Do not allocate its price by kind.
        byKind: Object.fromEntries(
            Array.from(kinds, (kind) => [kind, fieldStats(fields.filter((field) => field.kind === kind))] as const),
        ),
    };
}

function verifiedKeys(rows: BenchRow[]) {
    return new Set(
        rows.flatMap(({ id, fields }) =>
            fields.filter((field) => field.outcome === "verified").map(({ key }) => id + "/" + key),
        ),
    );
}

export function compare(local: BenchRow[], rows: BenchRow[], { requests, luna }: ReturnType<typeof sampleStats>) {
    const before = verifiedKeys(local);
    const after = verifiedKeys(rows);
    const gained = [...after].filter((key) => !before.has(key));
    const lost = [...before].filter((key) => !after.has(key));
    const unattributed = new Set(gained);
    const additionalVerified = gained.length - lost.length;
    const samples = rows.map((row) => {
        // A match and a later recovery can both concern the same control.
        // Show both links, but credit only the last accepted decision for it.
        const last = new Map<string, number>();
        const linked = (row.calls ?? []).map((call, index) => {
            const verified = new Set<string>();
            for (const decision of call.decisions) {
                if (
                    call.outcome !== "success" ||
                    decision.reason !== "accepted" ||
                    !/^(?:f\d+|reuse\d+_\d+|recovery)$/.test(decision.slot)
                ) {
                    continue;
                }
                for (const key of decision.keys) {
                    if (after.has(row.id + "/" + key)) {
                        verified.add(key);
                        last.set(key, index);
                    }
                }
            }
            return { ...call, verified: [...verified] };
        });
        const calls = linked.map((call, index) => {
            const credited = call.verified.filter(
                (key) => last.get(key) === index && unattributed.delete(row.id + "/" + key),
            );
            const cost = row.mode === "live" && call.usage.measured === 1 ? call.usage.cost : null;
            return {
                ...call,
                gained: credited,
                costPerAdditional: cost === null ? null : ratio(cost, credited.length),
            };
        });
        return { ...row, calls };
    });
    return {
        rows: samples,
        comparison: {
            gained,
            lost,
            unattributed: [...unattributed],
            additionalVerified,
            requestsPerAdditional: additionalVerified > 0 ? requests / additionalVerified : null,
            costPerAdditional: additionalVerified > 0 && luna.cost !== null ? luna.cost / additionalVerified : null,
        },
    };
}

export function regressions(rows: BenchRow[], baseline: Record<string, { misses: string[]; maxLuna: number }>) {
    const errors: string[] = [];
    if (!rows.length) {
        errors.push("No benchmark samples ran.");
    }
    for (const row of rows) {
        const key = row.mode + "/" + row.id;
        const limits = baseline[key];
        const calls = row.luna?.requests ?? 0;
        const stages = Object.values(row.features);
        if (row.submitted !== 0) {
            errors.push(key + " attempted submission");
        }
        if (
            stages.some((n) => !Number.isSafeInteger(n) || n < 0) ||
            calls !== stages.reduce((total, n) => total + n, 0) ||
            (row.calls && (row.calls.length !== calls || row.calls.some((call) => call.usage.requests !== 1))) ||
            row.requests !== calls
        ) {
            errors.push(key + " inconsistent request counts");
        }
        if (row.mode !== "live" && calls > (row.mode === "local" ? 0 : (limits?.maxLuna ?? 0))) {
            errors.push(key + " exceeded the Luna request budget with " + calls + " calls");
        }
        if (!row.fields.length) {
            errors.push(key + " has no sample fields");
        }
        for (const field of row.fields) {
            const failure = field.outcome === "wrong" || field.outcome === "unsafe";
            const missed = field.outcome === "missed" || field.outcome === "rejected";
            if (failure || (row.mode !== "live" && missed && !limits?.misses.includes(field.key))) {
                errors.push(key + "/" + field.key + " " + field.outcome);
            }
        }
    }
    return errors;
}
