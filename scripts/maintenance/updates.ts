/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Maintenance
 * @description Updates
 */

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { workspace } from "../inventory.ts";

type Candidate = { current?: string; latest: string; wanted?: string; dependencyType: string };
function pnpm(args: string[], capture = false) {
    const result = spawnSync("pnpm", args, {
        encoding: "utf8",
        stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
        maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0 && !(args.includes("outdated") && result.status === 1 && result.stdout)) {
        throw new Error("pnpm " + args.join(" ") + " failed");
    }
    return result.stdout;
}

function compare(a: string, b: string) {
    const parts = b.split(".");
    for (const [i, part] of a.split(".").entries()) {
        const delta = Number(part) - Number(parts[i]);
        if (delta) {
            return delta;
        }
    }
    return 0;
}
const stable = /^\d+\.\d+\.\d+$/;
export function eligibleVersion(current: string, latest: string, times: Record<string, string>, cutoff: number) {
    if (!stable.test(latest) || !stable.test(current)) {
        return undefined;
    }
    return Object.keys(times)
        .filter(
            (version) =>
                stable.test(version) &&
                compare(version, current) > 0 &&
                compare(version, latest) <= 0 &&
                Date.parse(times[version]!) <= cutoff,
        )
        .sort(compare)
        .at(-1);
}

function outdated(includeActions: boolean, compatible = false) {
    const args = ["--silent", "outdated", "-r", "--format", "json"];
    if (includeActions) {
        args.push("--include-github-actions");
    }
    if (compatible) {
        args.push("--compatible");
    }
    return outdatedEntries(JSON.parse(pnpm(args, true)), includeActions);
}

function isCandidate(value: unknown): value is Candidate {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value) &&
        "dependencyType" in value &&
        typeof value.dependencyType === "string" &&
        !!value.dependencyType.trim() &&
        "latest" in value &&
        typeof value.latest === "string" &&
        !!value.latest.trim() &&
        (!("current" in value) || (typeof value.current === "string" && !!value.current.trim())) &&
        (!("wanted" in value) || (typeof value.wanted === "string" && !!value.wanted.trim()))
    );
}

export function outdatedEntries(result: unknown, includeActions: boolean) {
    if (!result || Array.isArray(result) || typeof result !== "object") {
        throw new Error("Expected pnpm outdated JSON");
    }
    const entries: [string, Candidate][] = [];
    for (const [name, entry] of Object.entries(result)) {
        if (!name.trim() || name.startsWith("-") || !isCandidate(entry)) {
            throw new Error("Invalid pnpm outdated entry for " + name);
        }
        if ((entry.dependencyType === "githubAction") === includeActions) {
            entries.push([name, entry]);
        }
    }
    return entries;
}

function dependencies(dry: boolean) {
    const file = "pnpm-workspace.yaml";
    const catalog = parseDocument(readFileSync(file, "utf8"));
    if (catalog.errors[0]) {
        throw catalog.errors[0];
    }
    let changed = false;
    for (const [name, entry] of outdated(false)) {
        if (workspace.update.ignoreDeps.includes(name)) {
            continue;
        }
        const current = workspace.catalog[name];
        if (!current) {
            throw new Error("Expected a catalog entry for " + name);
        }
        const times = JSON.parse(pnpm(["view", name, "time", "--json"], true)) as Record<string, string>;
        const target = eligibleVersion(current, entry.latest, times, Date.now() - workspace.minimumReleaseAge * 60000);
        if (!target) {
            continue;
        }
        console.log(name, current, "->", target);
        catalog.setIn(["catalog", name], target);
        changed = true;
    }
    if (!changed) {
        console.log("No eligible package updates.");
    } else if (!dry) {
        writeFileSync(file, catalog.toString({ lineWidth: 0 }));
        pnpm(["install", "--no-frozen-lockfile"]);
    }
}

function actions(dry: boolean) {
    const names = [];
    for (const [name, entry] of outdated(true)) {
        console.log(name, entry.current, "->", entry.latest);
        names.push(name);
    }
    if (!names.length) {
        console.log("No GitHub Actions updates.");
    } else if (!dry) {
        pnpm(["update", "-r", "--latest", "--include-github-actions", ...names]);
        pnpm(["run", "check:workflows"]);
    }
}

function self(dry: boolean) {
    const file = "package.json";
    const pkg = JSON.parse(readFileSync(file, "utf8")) as { packageManager: string };
    const current = pkg.packageManager.slice("pnpm@".length);
    const info = JSON.parse(pnpm(["view", "pnpm", "version", "time", "--json"], true)) as {
        version: string;
        time: Record<string, string>;
    };
    const version = eligibleVersion(current, info.version, info.time, Date.now() - workspace.minimumReleaseAge * 60000);
    if (!version) {
        console.log("No eligible pnpm update.");
        return;
    }
    console.log("pnpm", current, "->", version);
    if (!dry) {
        pkg.packageManager = "pnpm@" + version;
        writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
        pnpm(["install", "--lockfile-only", "--no-frozen-lockfile"]);
    }
}

if (import.meta.main) {
    const [task = "", ...args] = process.argv.slice(2);
    if (args.some((arg) => arg !== "--dry-run")) {
        throw new Error("Only --dry-run is supported");
    }
    const dry = args.includes("--dry-run");
    switch (task) {
        case "update-all":
            dependencies(dry);
            actions(dry);
            break;
        case "update-dependencies":
            dependencies(dry);
            break;
        case "update-actions":
            actions(dry);
            break;
        case "update-self":
            self(dry);
            break;
        case "iud":
        case "ud":
            if (dry) {
                for (const [name, entry] of outdated(false, true)) {
                    console.log(name, entry.current, "->", entry.wanted);
                }
                if (task === "iud") {
                    console.log("Would install with a writable lockfile first.");
                }
                console.log("Would update within constraints and deduplicate the lockfile.");
            } else {
                if (task === "iud") {
                    pnpm(["install", "--no-frozen-lockfile"]);
                }
                pnpm(["update", "-r"]);
                pnpm(["dedupe"]);
            }
            break;
        default:
            throw new Error("Unknown update task");
    }
}
