/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Views
 */

import { rates, stages, type Stage, type Tracked } from "@get-hired/career-application";
import { format, company, due } from "./display.ts";

function Insights({ records }: { records: Tracked[] }) {
    const total = rates(records);
    const versions = new Map<string, Tracked[]>();
    for (const row of records) {
        if (row.applied === null) {
            continue;
        }
        const label = row.resume || "No recorded version";
        const group = versions.get(label) ?? [];
        group.push(row);
        versions.set(label, group);
    }
    return (
        <section className="at-insights">
            <h2>Application outcomes</h2>
            <p>
                Counts include milestones reached before a later status change. Rates use submitted applications in this
                selection.
            </p>
            {(
                [
                    ["Submitted", total.sent],
                    ["Interviewed", total.interviewed],
                    ["Offers", total.offered],
                ] as const
            ).map(([name, count]) => (
                <div
                    key={name}
                    className="at-bar"
                >
                    <span>{name}</span>
                    <progress
                        aria-label={name}
                        value={count}
                        max={total.sent || 1}
                    />
                    <b>{count}</b>
                </div>
            ))}
            <h2>Resume performance</h2>
            <p>Automatic versions are grouped by resume content and layout. Small samples can give misleading rates.</p>
            <div className="at-table">
                <table>
                    <thead>
                        <tr>
                            <th>Resume version</th>
                            <th>Sent</th>
                            <th>Interviews</th>
                            <th>Interview rate</th>
                            <th>Offers</th>
                            <th>Offer rate</th>
                        </tr>
                    </thead>
                    <tbody>
                        {[...versions]
                            .sort((a, b) => b[1].length - a[1].length)
                            .map(([key, rows]) => {
                                const group = rates(rows);
                                return (
                                    <tr key={key}>
                                        <td>{key}</td>
                                        <td>{group.sent}</td>
                                        <td>{group.interviewed}</td>
                                        <td>{group.interviewRate}</td>
                                        <td>{group.offered}</td>
                                        <td>{group.offerRate}</td>
                                    </tr>
                                );
                            })}
                    </tbody>
                </table>
            </div>
            {!total.sent && <p>Mark a submitted application as Applied to see outcomes here.</p>}
        </section>
    );
}

export function RecordViews({
    view,
    rows,
    hasRecords,
    today,
    stage,
    busy,
    open,
    move,
}: {
    view: "List" | "Board" | "Insights";
    rows: Tracked[];
    hasRecords: boolean;
    today: string;
    stage: string;
    busy: boolean;
    open(id: string): void;
    move(id: string, status: Stage): void;
}) {
    const status = (row: Tracked) => (
        <span
            className="at-stage"
            data-stage={row.status}
        >
            {row.status}
        </span>
    );
    const follow = (row: Tracked) =>
        row.followUp && <span className={due(row, today) ? "at-due" : ""}>{row.followUp}</span>;
    const getEmptyLabel = () => {
        if (busy) {
            return "Loading…";
        }
        if (hasRecords) {
            return "No matches";
        }
        return "Start with a job you like";
    };
    if (view === "Insights") {
        return <Insights records={rows} />;
    }
    if (!rows.length) {
        return (
            <div className="at-empty">
                <h2>{getEmptyLabel()}</h2>
                <p>
                    {hasRecords
                        ? "Adjust the search or filters."
                        : "Save a job in the assistant, start autofill or add an application here."}
                </p>
            </div>
        );
    }
    if (view === "List") {
        return (
            <div className="at-table">
                <table>
                    <thead>
                        <tr>
                            <th>Position &amp; company</th>
                            <th>Status</th>
                            <th>Submitted</th>
                            <th>Follow-up</th>
                            <th>Updated</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.id}>
                                <td>
                                    <button
                                        disabled={busy}
                                        onClick={() => void open(row.id)}
                                    >
                                        {row.title}
                                    </button>
                                    <small>{[company(row), row.location].filter(Boolean).join(" · ")}</small>
                                </td>
                                <td>{status(row)}</td>
                                <td>{row.applied ? format(row.applied) : "—"}</td>
                                <td>{follow(row) || "—"}</td>
                                <td>{format(row.updated)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }
    return (
        <div className="at-board">
            {stages
                .filter((name) => !stage || name === stage)
                .map((name) => {
                    const lane = rows.filter((row) => row.status === name);
                    return (
                        <section key={name}>
                            <h2>
                                {name} <small>{lane.length}</small>
                            </h2>
                            {lane.map((row) => (
                                <article key={row.id}>
                                    <button
                                        onClick={() => void open(row.id)}
                                        disabled={busy}
                                    >
                                        {row.title}
                                    </button>
                                    <small>{company(row)}</small>
                                    {follow(row)}
                                    <select
                                        aria-label={"Move " + row.title}
                                        disabled={busy}
                                        value={row.status}
                                        onChange={(e) => void move(row.id, e.target.value as Stage)}
                                    >
                                        {stages.map((option) => (
                                            <option key={option}>{option}</option>
                                        ))}
                                    </select>
                                </article>
                            ))}
                        </section>
                    );
                })}
        </div>
    );
}
