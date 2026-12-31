/**
 * @author GetHired Contributors
 * @package Tools Release
 * @namespace Root
 * @description Changesets
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "yaml";
import { compare, nextVersion, parseVersion, type Bump } from "./version.ts";
import { snapshot, type Write } from "./transaction.ts";

export { apply, preview } from "./transaction.ts";
const bumps: Bump[] = ["patch", "minor", "major"];
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
interface Entry {
    previousVersion: string;
    build: number;
    bump: Bump | "promote";
    digests: Record<string, string>;
}

function isMapping(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

function isEntry(value: unknown): value is Entry {
    return (
        isMapping(value) &&
        typeof value.previousVersion === "string" &&
        typeof value.build === "number" &&
        Number.isSafeInteger(value.build) &&
        value.build >= 1 &&
        (value.bump === "promote" || bumps.some((bump) => bump === value.bump)) &&
        isMapping(value.digests) &&
        Object.values(value.digests).every((v) => typeof v === "string")
    );
}

export function history(root: string, target: string) {
    const dir = target + "/.changeset/history";
    const versions = new Map<string, Entry & { notes: string }>();
    const ids = new Set<string>();
    for (const quarter of existsSync(join(root, dir)) ? readdirSync(join(root, dir)).sort() : []) {
        if (!/^\d{4}-Q[1-4]$/.test(quarter)) {
            continue;
        }
        const path = dir + "/" + quarter;
        const log = snapshot(root, path + "/CHANGELOG.md");
        const ledger: unknown = parse(snapshot(root, path + "/ledger.yaml") ?? "");
        if (!log || !isMapping(ledger)) {
            throw new Error("Missing changelog or ledger in " + path);
        }
        const blocks = log.replace(/\r\n/g, "\n").split(/^## /m).slice(1);
        if (blocks.length !== Object.keys(ledger).length) {
            throw new Error("History size mismatch in " + path);
        }
        for (const block of blocks.reverse()) {
            const [version = "", ...body] = block.split("\n");
            const entry = ledger[version];
            const notes = body.join("\n").trim();
            const prior = [...versions.entries()].at(-1);
            if (
                !isEntry(entry) ||
                !notes ||
                versions.has(version) ||
                compare(version, entry.previousVersion) <= 0 ||
                (prior && (entry.previousVersion !== prior[0] || entry.build !== prior[1].build + 1))
            ) {
                throw new Error("Broken release history at " + version);
            }
            for (const [id, hash] of Object.entries(entry.digests)) {
                if (ids.has(id) || !/^[0-9a-f]{64}$/.test(hash)) {
                    throw new Error("Invalid release intent " + id + " at " + version);
                }
                ids.add(id);
            }
            versions.set(version, { ...entry, notes });
        }
    }
    return { ids, versions };
}

export function planRelease(root: string, target: string, channel = "", date = new Date()) {
    if (!["", "stable", "beta"].includes(channel)) {
        throw new Error("Use CHANNEL=stable or CHANNEL=beta");
    }
    const path = target + "/version.json";
    const source = snapshot(root, path);
    if (!source) {
        throw new Error("Missing " + path);
    }
    const current = parseVersion(source);
    const { ids, versions } = history(root, target);
    if ([...versions.keys()].at(-1) !== current.version || versions.get(current.version)?.build !== current.build) {
        throw new Error("Version manifest and release history disagree");
    }
    const names = readdirSync(join(root, ".changeset"))
        .filter((n) => n.endsWith(".md") && n.toLowerCase() !== "readme.md")
        .sort();
    const changes = names.map((name) => {
        const id = name.slice(0, -3);
        if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || ids.has(id)) {
            throw new Error("Invalid or reused intent " + id);
        }
        const filePath = ".changeset/" + name;
        const before = snapshot(root, filePath)!;
        const match = before.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/);
        const meta = match && parse(match[1]!);
        const summary = match?.[2]?.trim();
        if (!summary || !meta || Object.keys(meta).length !== 1 || !bumps.includes(meta[target])) {
            throw new Error("Invalid changeset " + name + " for " + target);
        }
        return { id, path: filePath, before, summary, bump: meta[target] as Bump };
    });
    const beta = current.version.includes("-beta.");
    if (!changes.length && !(beta && channel === "stable")) {
        return;
    }
    const bump = changes.reduce<Bump>(
        (level, c) => (bumps.indexOf(c.bump) > bumps.indexOf(level) ? c.bump : level),
        "patch",
    );
    const next = nextVersion(current, bump, channel ? channel === "beta" : beta);
    const quarter = date.getUTCFullYear() + "-Q" + (Math.floor(date.getUTCMonth() / 3) + 1);
    const dir = target + "/.changeset/history/" + quarter;
    const ledger = snapshot(root, dir + "/ledger.yaml");
    const log = snapshot(root, dir + "/CHANGELOG.md");
    const entry: Entry = {
        previousVersion: current.version,
        build: next.build,
        bump: changes.length ? bump : "promote",
        digests: Object.fromEntries(changes.map((c) => [c.id, digest(c.before)])),
    };
    const separator = ledger && !ledger.endsWith("\n") ? "\n" : "";
    const nextLedger = (ledger ?? "") + separator + stringify({ [next.version]: entry }, { lineWidth: 0 });
    if (!isDeepStrictEqual(parse(nextLedger)[next.version], entry)) {
        throw new Error("Invalid release entry for " + next.version);
    }
    const summaries = changes.map((c) => "- " + c.summary.replace(/\r?\n(?=[^\r\n])/g, "\n  "));
    if (beta && channel === "stable") {
        for (const [v, item] of versions) {
            if (v.startsWith(next.version + "-beta.")) {
                summaries.push(item.notes);
            }
        }
    }
    const text = "# Changelog\n\n## " + next.version + "\n\n" + summaries.join("\n\n");
    const writes: Write[] = [
        {
            path: dir + "/CHANGELOG.md",
            before: log,
            after: (text + "\n\n" + (log ?? "").replace(/^# Changelog\s*/, "")).trimEnd() + "\n",
        },
        { path: dir + "/ledger.yaml", before: ledger, after: nextLedger },
        { path, before: source, after: JSON.stringify(next, null, 2) + "\n" },
        ...changes.map(({ path: filePath, before }) => ({ path: filePath, before, after: null })),
    ];
    return { current, next, entry, writes };
}
