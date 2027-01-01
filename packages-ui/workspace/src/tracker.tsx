/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Tracker
 */

import { rates, stages } from "@get-hired/career-application";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { BrowserAPI } from "@get-hired/browser-core";
import { Bell, ChartNoAxesColumn, Columns3, List, Plus, Search } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { company, due } from "./tracker/display.ts";
import { RecordDialog } from "./tracker/record-dialog.tsx";
import { RecordViews } from "./tracker/views.tsx";
import { useRecords } from "./tracker/use-records.ts";
import "./tracker.css";
const views = { List, Board: Columns3, Insights: ChartNoAxesColumn };
type Filters = { view: keyof typeof views; search: string; stage: string; since: string };
export type TrackerPosition = Filters & { previous?: Filters | undefined; top: number; left: number };
export default function Tracker({
    assistant,
    browser,
    initial,
    position,
    remember,
    today,
    refreshDue,
}: {
    assistant: Pick<AssistantAPI, "track">;
    browser: Pick<BrowserAPI, "tab">;
    initial?: string | undefined;
    position?: TrackerPosition | undefined;
    remember(next: TrackerPosition | undefined): void;
    today: string;
    refreshDue(): void;
}) {
    const { records, retry, open, move, create, busy, error, dialog, notice, stale, refreshList, moved, setMoved } =
        useRecords(assistant, initial, refreshDue);
    const root = useRef<HTMLDivElement>(null);
    const [view, switchView] = useState<keyof typeof views>(position?.view ?? "List");
    const [search, find] = useState(position?.search ?? "");
    const [stage, filter] = useState(position?.stage ?? "");
    const [previous, returnTo] = useState(position?.previous);
    const reminders = !!previous;
    const [since, limit] = useState(position?.since ?? "");
    const opened = useRef<string | undefined>(undefined);
    useLayoutEffect(() => {
        const element = root.current;
        if (!element || !records) {
            return;
        }
        if (position) {
            element.parentElement?.scrollTo(0, position.top);
            element.querySelector(".at-board, .at-table")?.scrollTo(position.left, 0);
            remember(undefined);
        }
        if (dialog) {
            opened.current = dialog.item?.id ?? "";
        } else if (!busy && opened.current !== undefined) {
            const trigger = element.querySelector<HTMLButtonElement>(
                '[data-attempt="' + CSS.escape(opened.current) + '"]:enabled',
            );
            (trigger ?? element.querySelector<HTMLButtonElement>(".at-primary"))?.focus();
            opened.current = undefined;
        }
        if (moved && !busy) {
            const card =
                element.querySelector<HTMLSelectElement>(`[data-record="${CSS.escape(moved)}"]:enabled`) ??
                element.querySelector<HTMLSelectElement>(".at-board select:enabled") ??
                element.querySelector<HTMLSelectElement>(".at-filter select");
            card?.focus();
            setMoved(undefined);
        }
    }, [records, dialog, remember, position, moved, busy, setMoved]);
    if (!records) {
        return (
            <div className="at">
                <h1>Applications</h1>
                {error ? (
                    <div className="at-row">
                        <p className="at-error" role="alert">
                            {error}
                        </p>
                        <button onClick={retry}>Retry</button>
                    </div>
                ) : (
                    <p className="at-empty" role="status">
                        Loading…
                    </p>
                )}
            </div>
        );
    }
    const start = since ? new Date(since + "T00:00:00").getTime() : 0;
    const rows = records.filter(
        (row) =>
            (!stage || row.status === stage) &&
            (!reminders || due(row, today)) &&
            (row.applied ?? row.created) >= start &&
            [row.title, company(row), row.location, row.notes, row.resume, row.url]
                .join(" ")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
    );
    const count = records.filter((r) => due(r, today)).length;
    const totals = rates(rows);
    const clear = () => {
        returnTo(undefined);
        filter("");
        find("");
        limit("");
    };
    return (
        <div className="at" ref={root}>
            <header className="at-row">
                <h1>Applications</h1>
                <button className="at-primary" disabled={busy} onClick={create}>
                    <Plus size={16} />
                    Add application
                </button>
            </header>
            <div className="at-summary">
                {(
                    [
                        ["In progress", rows.filter((r) => r.status === "Applying").length],
                        ["Submitted", totals.sent],
                        ["Interview rate", totals.interviewRate],
                        ["Offer rate", totals.offerRate],
                    ] as const
                ).map(([title, value]) => (
                    <div key={title}>
                        <span>{title}</span>
                        <strong>{value}</strong>
                    </div>
                ))}
            </div>
            <div className="at-row at-modes">
                <div role="group" aria-label="Application view">
                    {(Object.keys(views) as (keyof typeof views)[]).map((name) => {
                        const Icon = views[name];
                        return (
                            <button key={name} aria-pressed={name === view} onClick={() => void switchView(name)}>
                                <Icon size={16} />
                                {name}
                            </button>
                        );
                    })}
                </div>
                <button
                    className={count ? "at-due" : ""}
                    aria-pressed={reminders}
                    onClick={() => {
                        if (previous) {
                            find(previous.search);
                            filter(previous.stage);
                            limit(previous.since);
                            switchView(previous.view);
                            returnTo(undefined);
                        } else {
                            clear();
                            returnTo({ view, search, stage, since });
                            if (view === "Insights") {
                                switchView("List");
                            }
                        }
                    }}
                >
                    <Bell size={16} />
                    {previous && "Back to " + previous.view + " · "}
                    {count} {count === 1 ? "follow-up" : "follow-ups"} due
                </button>
            </div>
            <div className="at-row at-filter">
                <label>
                    <Search size={16} />
                    <input
                        type="search"
                        aria-label="Search applications"
                        placeholder="Search company, role or notes"
                        value={search}
                        onChange={(e) => void find(e.target.value)}
                    />
                </label>
                <select aria-label="Filter by status" value={stage} onChange={(e) => void filter(e.target.value)}>
                    <option value="">All statuses</option>
                    {stages.map((name) => (
                        <option key={name}>{name}</option>
                    ))}
                </select>
                <label>
                    Since
                    <input
                        type="date"
                        aria-label="Application date from"
                        value={since}
                        onChange={(e) => void limit(e.target.value)}
                    />
                </label>
                {(search || stage || reminders || since) && <button onClick={clear}>Clear</button>}
            </div>
            {!dialog && notice && <p role="status">{notice}</p>}
            {!dialog && stale && (
                <p role="alert">
                    Application list may be out of date.{" "}
                    <button disabled={busy} onClick={refreshList}>
                        Refresh list
                    </button>
                </p>
            )}
            {!dialog && error && (
                <p className="at-error" role="alert">
                    {error}
                </p>
            )}

            <RecordViews
                view={view}
                rows={rows}
                hasRecords={!!records.length}
                today={today}
                stage={stage}
                busy={busy || stale}
                open={open}
                move={move}
            />
            {dialog && (
                <RecordDialog
                    key={dialog.item?.id ?? "new"}
                    state={dialog}
                    openJob={(url) => {
                        remember({
                            view,
                            search,
                            stage,
                            since,
                            previous,
                            top: root.current?.parentElement?.scrollTop ?? 0,
                            left: root.current?.querySelector(".at-board, .at-table")?.scrollLeft ?? 0,
                        });
                        browser.tab({ action: "new", url });
                    }}
                />
            )}
        </div>
    );
}
