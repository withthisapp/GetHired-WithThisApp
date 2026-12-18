/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Transition
 */

import { execFileSync } from "node:child_process";
import { history } from "@get-hired/release/changesets";
import { compare, parseVersion, readVersion, type Version } from "@get-hired/release/version";

const target = "apps/desktop";
const manifest = target + "/version.json";

export function releaseDetails() {
    const current = readVersion(manifest);
    const { versions } = history(".", target);
    const entry = versions.get(current.version);
    if (!entry || entry.build !== current.build || [...versions.keys()].at(-1) !== current.version) {
        throw new Error("Release version must match the latest ledger and changelog entry");
    }
    return { ...current, notes: entry.notes, versions };
}

export function advanced(before: Version, after: Version) {
    if (before.version === after.version && before.build === after.build) {
        return false;
    }
    if (compare(after.version, before.version) <= 0 || after.build <= before.build) {
        throw new Error("Version and build must both increase");
    }
    return true;
}

export function transition(before: string) {
    if (!/^[a-f0-9]{40}$/.test(before) || /^0+$/.test(before)) {
        throw new Error("Expected the previous main commit");
    }
    const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });
    const { version, build, versions } = releaseDetails();
    // The first manifest adopts the former desktop package version as build 1.
    const previous: Version = git("ls-tree", before, "--", manifest)
        ? parseVersion(git("show", before + ":" + manifest))
        : { version: JSON.parse(git("show", before + ":" + target + "/package.json")).version, build: 1 };
    if (versions.get(previous.version)?.build !== previous.build) {
        throw new Error("Missing previous release in ledger");
    }
    return advanced(previous, { version, build }) ? { version, build } : undefined;
}
