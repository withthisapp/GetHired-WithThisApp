/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Snapshot
 */

import { useRef, useState } from "react";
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
    const picker = useRef<HTMLInputElement>(null);
    const [file, choose] = useState<{ name: string; bytes: Uint8Array<ArrayBuffer> }>();
    const [ready, setReady] = useState(false);
    const [reading, read] = useState(false);
    const [error, warn] = useState("");
    async function check(input: File) {
        read(true);
        choose(undefined);
        setReady(false);
        warn("");
        try {
            if (input.size > 10_000_000) {
                return void warn("Choose a PDF up to 10 MB.");
            }
            const data = new Uint8Array(await input.arrayBuffer());
            if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-") {
                return void warn("Choose a PDF file.");
            }
            choose({ name: input.name, bytes: data });
        } catch {
            warn("Could not read the selected file.");
        } finally {
            read(false);
        }
    }
    return (
        <>
            <h3>Application snapshot</h3>
            <small>
                Stored locally without additional encryption. Only supported answers observed by Get Hired are shown.
            </small>
            <div className="at-row">
                {item.hasPDF && (
                    <button disabled={busy || !!file} onClick={togglePDF}>
                        {bytes ? "Hide PDF" : "View saved PDF"}
                    </button>
                )}
                {(!item.hasPDF || !item.applied) && (
                    <button disabled={busy || reading} onClick={() => void picker.current?.click()}>
                        {item.hasPDF ? "Replace saved PDF" : "Add submitted PDF"}
                    </button>
                )}
            </div>
            <input
                ref={picker}
                hidden
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = "";
                    if (selected) {
                        void check(selected);
                    }
                }}
            />
            {error && <p role="alert">{error}</p>}
            {reading && <p role="status">Reading PDF…</p>}
            {file && (
                <>
                    <p>Review {file.name}. A submitted PDF cannot be replaced.</p>
                    <Proof bytes={file.bytes} onReady={setReady} />
                    <div className="at-row">
                        <button disabled={busy} onClick={() => void choose(undefined)}>
                            Cancel
                        </button>
                        <button
                            disabled={!ready || busy}
                            onClick={() => void change({ action: "attach", id: item.id, ...file })}
                        >
                            Save PDF to this application
                        </button>
                    </div>
                </>
            )}
            {item.resume && <small>{item.resume}</small>}
            {bytes && !file && <Proof bytes={bytes} />}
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
