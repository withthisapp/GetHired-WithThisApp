/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Snapshot
 */

import type { RecordDetail } from "@get-hired/career-application";
import { Proof } from "@get-hired/ui-career/proof";
import type { RecordDialogState } from "./use-records.ts";
export function Snapshot({
    item,
    busy,
    bytes,
    togglePDF,
    change,
}: Pick<RecordDialogState, "busy" | "bytes" | "togglePDF" | "change"> & { item: RecordDetail }) {
    return (
        <>
            <h3>Application snapshot</h3>
            <small>
                Stored locally without additional encryption. Only supported answers observed by Get Hired are shown.
            </small>
            <div className="at-row">
                {item.hasPDF && (
                    <button disabled={busy} onClick={togglePDF}>
                        {bytes ? "Hide PDF" : "View saved PDF"}
                    </button>
                )}
                {(!item.hasPDF || !item.applied) && (
                    <button disabled={busy} onClick={() => void change({ action: "attach", id: item.id })}>
                        {item.hasPDF ? "Replace saved PDF" : "Add submitted PDF"}
                    </button>
                )}
            </div>
            {item.resume && <small>{item.resume}</small>}
            {bytes && <Proof bytes={bytes} />}
            <details>
                <summary>Job description</summary>
                <p>{item.description || "No description captured."}</p>
            </details>
            {item.report && (
                <details>
                    <summary>Job analysis</summary>
                    {item.report.requirements.map((r, i) => (
                        <div key={i}>
                            <strong>{r.text}</strong>
                            <p>
                                {r.sources.map((s) => s.statement).join("\n") || r.question || "No evidence captured."}
                            </p>
                        </div>
                    ))}
                    <h3>Generated resume text</h3>
                    <p>{item.report.resume}</p>
                </details>
            )}
            {item.answers ? (
                <details>
                    <summary>Answers ({item.answers.length})</summary>
                    {item.answers.map((a) => (
                        <div key={a.question}>
                            <strong>{a.question}</strong>
                            {a.draft && (
                                <>
                                    <small>Sol draft</small>
                                    <p>{a.draft}</p>
                                </>
                            )}
                            {a.answer !== undefined && (
                                <>
                                    <small>Last observed answer</small>
                                    <p>{a.answer || "Cleared"}</p>
                                </>
                            )}
                        </div>
                    ))}
                </details>
            ) : (
                <p>Saved answers are unavailable.</p>
            )}
            <h3>Timeline</h3>
            <ol>
                {item.events.map((event, i) => (
                    <li key={i}>
                        {event.message}
                        <small>{new Date(event.time).toLocaleString()}</small>
                    </li>
                ))}
            </ol>
        </>
    );
}
