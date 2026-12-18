/**
 * @author GetHired Contributors
 * @package UI Settings
 * @namespace Root
 * @description Usage
 */

import type { Feature, SettingsAPI, UsageRow } from "@get-hired/agent-settings";
import { ChartNoAxesColumn } from "lucide-react";
import { useEffect, useState } from "react";

const features: Record<Feature, string> = {
    chat: "Profile chat",
    profile: "Profile questions",
    explore: "Explore folder",
    import: "Import resume",
    flow: "Autofill decisions",
    match: "Match fields",
    option: "Suggest option",
    analyze: "Analyze job",
    fit: "Resume layout",
    draft: "Draft answer",
};
const number = (value: number | null) => value?.toLocaleString() ?? "—";
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
const money = (value: number | null) => {
    if (value === null) {
        return "—";
    }
    if (value > 0 && value < 1e-6) {
        return "<$0.000001";
    }
    return usd.format(value);
};

function Breakdown({ rows }: { rows: UsageRow[] }) {
    const sum = (key: Exclude<keyof UsageRow, "model" | "feature">) =>
        rows.reduce((total, row) => total + (row[key] ?? 0), 0);
    const measured = sum("measured");
    const requests = sum("requests");
    const cost = measured && rows.every((r) => !r.measured || r.cost !== null) ? sum("cost") : null;
    return (
        <>
            <dl>
                <div>
                    <dt>API requests</dt>
                    <dd>{number(requests)}</dd>
                </div>
                <div>
                    <dt>Reported tokens</dt>
                    <dd>{number(measured ? sum("input") + sum("output") : null)}</dd>
                </div>
                <div>
                    <dt>Estimated cost</dt>
                    <dd>{money(cost)}</dd>
                </div>
            </dl>
            <p role="status">
                {number(requests - sum("failed") - sum("cancelled"))} successful · {number(sum("failed"))} failed ·{" "}
                {number(sum("cancelled"))} cancelled
            </p>
            {measured < requests && (
                <p>
                    Token counts and estimates cover {number(measured)} of {number(requests)} requests.
                </p>
            )}
            <div className="gh-usage-table">
                <table aria-label="API requests by feature and model">
                    <thead>
                        <tr>
                            <th scope="col">Feature / model</th>
                            <th scope="col">Requests</th>
                            <th scope="col">Input</th>
                            <th scope="col">Output</th>
                            <th scope="col">Avg. time</th>
                            <th scope="col">Est. cost</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.feature + row.model}>
                                <th scope="row">
                                    {features[row.feature]}
                                    <small>{row.model}</small>
                                </th>
                                <td>{number(row.requests)}</td>
                                <td>{number(row.input)}</td>
                                <td>{number(row.output)}</td>
                                <td>{Math.round(row.duration / row.requests)} ms</td>
                                <td>{money(row.cost)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {measured > 0 && (
                <p>
                    Input includes {number(sum("cached"))} cached reads and {number(sum("written"))} cache writes.
                    Output includes {number(sum("reasoning"))} reasoning tokens.
                </p>
            )}
            <p>Estimates use standard USD rates. Actual charges may vary. A dash means data is unavailable.</p>
        </>
    );
}

export function Usage({ settings }: { settings: SettingsAPI }) {
    const [days, setDays] = useState(30);
    const [rows, setRows] = useState<UsageRow[] | null>();
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        let active = true;
        setRows(undefined);
        const since = new Date();
        since.setHours(0, 0, 0, 0);
        since.setDate(since.getDate() - days + 1);
        void settings
            .usage(days ? since.getTime() : 0)
            .catch(() => null)
            .then((result) => {
                if (active) {
                    setRows(result);
                }
            });
        return () => {
            active = false;
        };
    }, [settings, days, retry]);

    const getUsageTable = () => {
        if (rows === undefined) {
            return <p role="status">Loading usage…</p>;
        }
        if (rows === null) {
            return (
                <p role="alert">
                    Could not read usage.{" "}
                    <button
                        type="button"
                        onClick={() => void setRetry((n) => n + 1)}
                    >
                        Retry
                    </button>
                </p>
            );
        }
        if (rows.length) {
            return <Breakdown rows={rows} />;
        }
        return <p role="status">No AI requests recorded for this period.</p>;
    };
    return (
        <section
            className="gh-usage"
            aria-labelledby="usage-heading"
        >
            <header>
                <ChartNoAxesColumn
                    size={21}
                    aria-hidden="true"
                />
                <div>
                    <h2 id="usage-heading">AI usage</h2>
                    <p>All keys on this device</p>
                </div>
                <select
                    aria-label="Usage period"
                    value={days}
                    onChange={(e) => void setDays(Number(e.target.value))}
                >
                    <option value={1}>Today</option>
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={0}>All time</option>
                </select>
            </header>
            {getUsageTable()}
        </section>
    );
}
