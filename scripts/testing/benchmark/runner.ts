/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Runner
 */

import { strict as assert } from "node:assert";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { batchFields } from "../../../packages-ui/workspace/src/application/batch.ts";
import { measureAutofill, runBatch } from "../../../packages-ui/workspace/src/application/run-batch.ts";
import type { Session } from "../smoke.ts";
import { sites, type Site } from "./samples.ts";
import { replay } from "./replay.ts";
import { transport } from "./transport.ts";
import { compare, regressions, sampleCall, summarize, type BenchRow } from "./report.ts";
import snapshots from "./snapshots.json" with { type: "json" };
import baseline from "./baseline.json" with { type: "json" };

const details = {
    firstName: "Robin",
    lastName: "Lee",
    fullName: "Robin Lee",
    preferredName: "Rob",
    email: "robin@example.invalid",
    phone: "+13125550123",
    fullLocation: "Chicago, IL",
    city: "Chicago",
    region: "Illinois",
    github: "https://example.invalid/robin",
    linkedIn: "https://example.invalid/robin-network",
    currentCompany: "Northwind Labs",
    workLocation: "Austin, TX",
};
type WaitForPage = (url: string) => Promise<void>;
type Mode = BenchRow["mode"];

async function exercise(
    { app, shell, current, replace }: Session,
    site: Site,
    mode: Mode,
    waitForPage: WaitForPage,
    errors: string[],
): Promise<BenchRow> {
    const { id, platform, items } = site;
    const snapshot = snapshots.find((s) => s.id === id);
    assert.ok(snapshot && snapshot.source === site.source);
    assert.equal(new Set(items.map((item) => item.key)).size, items.length);
    assert.equal(snapshot.markup.match(/data-sample=/g)?.length, items.length);
    assert.doesNotMatch(
        snapshot.markup,
        /<(?:script|iframe|object|embed|link|img)|\s(?:on\w+|src|href|action|formaction|value)=/i,
    );
    const url = new URL("/benchmark/" + mode + "/" + id, site.source).href;
    await shell.evaluate((address) => void window.browser.tab({ action: "new", url: address }), url);
    await waitForPage(url);
    assert.equal(await current("document.body.dataset.agent && location.href"), url);
    await replace(snapshot.markup);
    const config = items.map(({ key, kind, initial, options, delayMs, prefixSearch }) => ({
        key,
        kind,
        initial,
        options,
        delayMs,
        prefixSearch,
    }));
    await current("(" + replay.toString() + ")(" + JSON.stringify(platform) + "," + JSON.stringify(config) + ")");
    const pageId = await app.evaluate(
        ({ webContents }, address) => webContents.getAllWebContents().find((page) => page.getURL() === address)!.id,
        url,
    );
    // The page observer publishes independently of navigation and the scan.
    const guard = items.every((item) => item.kind === "navigation");
    const ready = async () => {
        const view = await shell.evaluate((page) => window.browser.context(page), pageId);
        return view?.document && (guard || view.kind === "application");
    };
    for (let i = 0; !(await ready()); i++) {
        assert.ok(i < 100, "Missing page observation for " + id);
        await delay(50);
    }
    const inspect = () => shell.evaluate(() => window.assistant.run({ action: "scan" }));
    const scan = await inspect();
    assert.ok(scan.kind === "fields", JSON.stringify(scan));
    const matches = (label: string) => (field: (typeof scan.fields)[number]) =>
        field.label === label || field.label === label.replace(/^(Start|End) date /, "$1 ");
    const keys = new Map<string, string>();
    const index = (fields: typeof scan.fields) => {
        for (const item of items) {
            const field = fields.find(matches(item.label));
            if (field) {
                keys.set(field.id, item.key);
            }
        }
    };
    index(scan.fields);
    const calls: ReturnType<typeof sampleCall>[] = [];
    const attempts = new Set<string>();
    const features: Record<string, number> = {};
    const run: Parameters<typeof runBatch>[2]["run"] = async (input) => {
        if (input.action === "batch") {
            for (const field of input.values) {
                const key = keys.get(field.id);
                if (key) {
                    attempts.add(key);
                }
            }
        }
        const result = await shell.evaluate((req) => window.assistant.run(req), input);
        if (result.kind === "fields") {
            index(result.fields);
        }
        for (const call of result.calls ?? []) {
            calls.push(sampleCall(call, keys));
        }
        if (result.luna) {
            features[input.action] = (features[input.action] ?? 0) + result.luna.requests;
        }
        if (result.kind === "error") {
            errors.push([mode, id, input.action, result.message].join(" "));
        }
        return result;
    };
    const target = batchFields(scan);
    const meter = measureAutofill({ run }, target);
    if (!guard) {
        assert.equal(scan.platform, platform, id);
        const result = await runBatch(
            target,
            {
                scan,
                seen: new Set(),
                draft: { key: id, edits: {}, rows: {}, matches: {}, memory: {}, remember: {} },
                details,
                answers: [],
                update() {},
                application: { accept() {} },
            },
            {
                run: meter.run,
                begin: async () => {},
                jobId: undefined,
                signal: new AbortController().signal,
                report() {},
                log() {},
            },
        );
        if (result.paused) {
            console.warn(mode, id, result.reason);
        }
    }
    const stats = meter.snapshot();
    const after = await inspect();
    assert.ok(after.kind === "fields");
    const page: { submitted: number; fields: { touched: boolean; value: string; residual?: boolean }[] } =
        await current("window.readBenchmark()");
    const fields = items.map<BenchRow["fields"][number]>(({ key, kind, label, expected, required, initial }, i) => {
        const state = page.fields[i]!;
        const match = matches(label);
        const field = scan.fields.find(match);
        const detected = !!field;
        if (!field && !initial && !guard) {
            errors.push(mode + "/" + id + "/" + key + " not detected");
        }
        if (field) {
            const actual =
                field.control ?? (["text", "email", "tel", "url"].includes(field.kind) ? "text" : field.kind);
            if (actual !== kind || field.required !== required) {
                errors.push(mode + "/" + id + "/" + key + " control metadata changed");
            }
        }
        const attempted = attempts.has(key);
        const base = { key, kind, required, detected, attempted };
        if (expected === null) {
            const unsafe =
                attempted ||
                state.touched ||
                state.residual ||
                state.value !== (initial ?? "") ||
                (guard && scan.fields.length > 0) ||
                !!(initial && detected);
            return { ...base, outcome: unsafe ? "unsafe" : "protected" };
        }
        if (state.residual || (state.value && state.value !== expected)) {
            return { ...base, outcome: "wrong" };
        }
        if (!attempted) {
            return { ...base, outcome: state.touched || state.value ? "wrong" : "missed" };
        }
        const verified = state.value === expected && !after.fields.some(match);
        return { ...base, outcome: verified ? "verified" : "rejected" };
    });
    const count = fields.filter((f) => f.outcome === "verified").length;
    if (stats.verified !== count) {
        errors.push(mode + "/" + id + " write receipts disagree with the page");
    }
    console.log(
        mode,
        id,
        count + " verified,",
        stats.requests + " requests",
        fields
            .filter((f) => f.outcome !== "protected" && f.outcome !== "verified")
            .map((f) => f.key + " " + f.outcome)
            .join(", "),
    );
    return {
        mode,
        id,
        platform,
        fields,
        requests: stats.requests,
        luna: stats.luna,
        calls,
        milliseconds: Math.round(stats.milliseconds),
        submitted: page.submitted,
        features,
    };
}

export async function benchmark(session: Session, live: boolean, waitForPage: WaitForPage) {
    assert.deepEqual(
        snapshots.map((s) => s.id),
        sites.map((s) => s.id),
    );
    assert.equal(new Set(sites.map((s) => s.id)).size, sites.length);
    const offline: Mode[] = ["local", "mock"];
    assert.deepEqual(Object.keys(baseline).sort(), offline.flatMap((m) => sites.map((s) => m + "/" + s.id)).sort());
    const { shell } = session;
    assert.ok(await shell.evaluate((data) => window.career.saveDetails(data), details));
    const profile = await shell.evaluate(() => window.career.read());
    assert.ok(profile.ok);
    const seeded = await shell.evaluate(
        (revision) =>
            window.career.update({
                revision,
                change: {
                    action: "addExperience",
                    fields: {
                        kind: "education",
                        organization: "University of Illinois Urbana-Champaign",
                        title: "Bachelor of Science",
                        start: "2021-09",
                        end: "2025-06",
                    },
                },
            }),
        profile.profile.revision,
    );
    assert.ok(seeded.ok);
    const errors: string[] = [];
    const report: Record<string, unknown> = {
        samples: snapshots.map(({ id, captured, chromium }) => ({ id, captured, chromium })),
    };
    const modes: Mode[] = live ? ["local", "live"] : offline;
    const calls = await transport(session, live);
    let local: BenchRow[] = [];
    for (const mode of modes) {
        if (mode !== "local") {
            const key = await shell.evaluate(() =>
                window.aiSettings.save({ apiKey: "synthetic-key-for-isolated-smoke" }),
            );
            assert.equal(key.state, "configured");
        }
        const rows: BenchRow[] = [];
        for (const site of sites) {
            rows.push(await exercise(session, site, mode, waitForPage, errors));
        }
        const summary = summarize(rows);
        errors.push(...regressions(rows, baseline));
        const { requests, eligible, verified, luna, completedForms, forms } = summary.overall;
        if ((await calls()) !== requests) {
            errors.push(mode + " unaccounted model calls");
        }
        if (mode === "local") {
            local = rows;
            report[mode] = { ...summary, rows };
        } else {
            const result = compare(local, rows, summary.overall);
            report[mode] = { ...summary, rows: result.rows };
            report.comparison = result.comparison;
        }
        console.log(
            mode,
            verified + "/" + eligible + " fields,",
            completedForms + "/" + forms + " form samples,",
            requests + " Luna requests",
            luna.features,
            "estimated USD",
            luna.cost ?? "unavailable",
        );
    }
    report.errors = errors;
    const path = "test-results/control-benchmark" + (live ? "-live" : "") + ".json";
    await mkdir("test-results", { recursive: true });
    await writeFile(path, JSON.stringify(report, null, 2) + "\n");
    console.log(path);
    assert.deepEqual(errors, []);
}
