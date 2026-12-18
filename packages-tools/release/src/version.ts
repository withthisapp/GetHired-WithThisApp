/**
 * @author GetHired Contributors
 * @package Tools Release
 * @namespace Root
 * @description Version
 */

import { readFileSync } from "node:fs";

export interface Version {
    version: string;
    build: number;
}
export type Bump = "patch" | "minor" | "major";

export function parts(version: string) {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.([1-9]\d*))?$/.exec(version);
    if (!match || match.slice(1).some((v) => v && !Number.isSafeInteger(Number(v)))) {
        throw new Error("Expected X.Y.Z or X.Y.Z-beta.N");
    }
    return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ? Number(match[4]) : Infinity] as const;
}

export function parseVersion(source: string): Version {
    const data = JSON.parse(source);
    if (
        typeof data?.version !== "string" ||
        !Number.isSafeInteger(data.build) ||
        data.build < 1 ||
        Object.keys(data).length !== 2
    ) {
        throw new Error("Expected a version and a positive integer build");
    }
    parts(data.version);
    return data;
}

export const readVersion = (file: string) => parseVersion(readFileSync(file, "utf8"));

export function compare(a: string, b: string) {
    const right = parts(b);
    const left = parts(a);
    for (const i of [0, 1, 2, 3] as const) {
        if (left[i] !== right[i]) {
            return left[i] - right[i];
        }
    }
    return 0;
}

export function nextVersion(current: Version, bump: Bump, beta: boolean): Version {
    const [major, minor, patch, serial] = parts(current.version);
    let base;
    if (Number.isFinite(serial)) {
        base = [major, minor, patch];
    } else if (bump === "major") {
        base = [major + 1, 0, 0];
    } else if (bump === "minor") {
        base = [major, minor + 1, 0];
    } else {
        base = [major, minor, patch + 1];
    }
    const version = base.join(".") + (beta ? "-beta." + (Number.isFinite(serial) ? serial + 1 : 1) : "");
    return parseVersion(JSON.stringify({ version, build: current.build + 1 }));
}
