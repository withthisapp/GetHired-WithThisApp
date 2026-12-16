/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Results
 */

import { sites, type BrowserAPI, type Site } from "@get-hired/browser-core";
import { useState } from "react";

export const checks = [
    ["Sign-in", "Sign in using a test account when the site supports it."],
    ["Redirects", "Open a job and follow Apply, including any new window."],
    ["Forms", "Fill sample fields and check that edits survive moving between steps."],
    ["Upload", "Choose a dummy PDF and verify its name. A site may upload it immediately."],
    ["Session", "Quit and reopen Get Hired, then check whether the site remembers you."],
] as const;
export const outcomes = ["Untested", "Pass", "Fail", "Blocked", "N/A"] as const;
export type Result = typeof outcomes[number];
export type Results = Record<string, Result>;
const storageKey = "checks-v1";

function readResults(): Results {
    try {
        const data = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
        return Object.fromEntries(Object.entries(data).filter(([, v]) => outcomes.includes(v as Result))) as Results;
    } catch {
        return {};
    }
}

export function useResults() {
    const [results, setResults] = useState(readResults);
    function record(site: Site, check: string, value: Result) {
        const updated = { ...results, [site + check]: value };
        localStorage.setItem(storageKey, JSON.stringify(updated));
        setResults(updated);
    }
    return { results, record };
}

export function exportResults(results: Results, versions: BrowserAPI["versions"]) {
    const rows = [
        ["Site", "Entry point", ...checks.map(([label]) => label), "Electron", "Chromium"],
        ...sites.map(site => [
            site.name, site.url, ...checks.map(([label]) => results[site.name + label] ?? "Untested"),
            versions.electron, versions.chromium,
        ]),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([rows.map(row => row.join(",")).join("\r\n")], { type: "text/csv" }));
    link.download = "get-hired-checks.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
