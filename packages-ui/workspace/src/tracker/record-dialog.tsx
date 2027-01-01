/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Record Dialog
 */

import { ExternalLink, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { company, createDateFormatter } from "./display.ts";
import { NewRecord, EditRecord, formText } from "./editor.tsx";
import { Snapshot } from "./snapshot.tsx";
import type { RecordDialogState } from "./use-records.ts";

export function RecordDialog({ state, openJob }: { state: RecordDialogState; openJob(url: string): void }) {
    const { item, busy, notice, error, change, close, bytes, togglePDF } = state;
    const format = createDateFormatter();
    const [deleting, setDeleting] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    function canLeave() {
        if (busy) {
            return false;
        }
        const form = dialog.current?.querySelector("form");
        if (!form) {
            return true;
        }
        const data = new FormData(form);
        const dirty = item
            ? data.get("status") !== item.status ||
              data.get("notes") !== item.notes ||
              data.get("followUp") !== item.followUp ||
              (!item.hasPDF && formText(data.get("resume")).trim() !== item.resume.trim())
            : [...data.values()].some(Boolean);
        return !dirty || window.confirm("Discard your unsaved application changes?");
    }
    function dismiss() {
        if (canLeave()) {
            close();
        }
    }
    useLayoutEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => void element?.close();
    }, []);
    return (
        <dialog
            ref={dialog}
            aria-labelledby="at-title"
            onCancel={(e) => {
                e.preventDefault();
                dismiss();
            }}
        >
            <div className="at-row">
                <h2 id="at-title">{item?.title ?? "Add application"}</h2>
                <button aria-label="Close application" disabled={busy} onClick={dismiss}>
                    <X size={18} />
                </button>
            </div>
            {error && (
                <p className="at-error" role="alert">
                    {error}
                </p>
            )}
            {notice && <p role="status">{notice}</p>}
            {state.stale && (
                <p role="alert">
                    Application list may be out of date.{" "}
                    <button disabled={busy} onClick={state.refreshList}>
                        Refresh list
                    </button>
                </p>
            )}
            {!item && <NewRecord busy={busy} change={change} />}
            {item && (
                <>
                    <div className="at-row">
                        <p>{[company(item), item.location].filter(Boolean).join(" · ")}</p>
                        {item.url && (
                            <button
                                disabled={busy}
                                onClick={() => {
                                    if (canLeave()) {
                                        openJob(item.url);
                                    }
                                }}
                            >
                                Open job <ExternalLink size={14} />
                            </button>
                        )}
                    </div>
                    <small>
                        {item.applied ? "Submitted " + format(item.applied) : "Created " + format(item.created)} ·{" "}
                        {item.url && new URL(item.url).hostname}
                    </small>
                    {item.status === "Applying" && (
                        <p>{item.step} · Check the site and mark Applied if you already submitted.</p>
                    )}

                    <EditRecord item={item} busy={busy} change={change} />
                    <Snapshot
                        key={item.resume}
                        item={item}
                        busy={busy}
                        change={change}
                        bytes={bytes}
                        togglePDF={togglePDF}
                    />
                    <div className="at-row">
                        {deleting ? (
                            <>
                                <p>
                                    Delete {item.title} at {company(item)} from {format(item.created)} and its snapshot?
                                </p>
                                <button onClick={() => void setDeleting(false)}>Cancel</button>
                                <button
                                    className="at-error"
                                    disabled={busy}
                                    onClick={() => void change({ action: "remove", id: item.id })}
                                >
                                    Delete record and snapshot
                                </button>
                            </>
                        ) : (
                            <button className="at-error" onClick={() => void setDeleting(true)}>
                                Delete application
                            </button>
                        )}
                    </div>
                </>
            )}
        </dialog>
    );
}
