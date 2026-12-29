/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Toolbar
 */

import { useId, useLayoutEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { SudoButton } from "@sudoui-react/button/styled";
import type { VersionEditor } from "./use-versions.ts";

export function VersionToolbar({ editor }: { editor: VersionEditor }) {
    const { draft, versions, notice, dirty, busy, confirm, ask, save, proceed, selectVersion, change, close } = editor;
    const { restoredFrom } = editor;
    const saved = versions.find((item) => item.id === draft.id);
    const canDelete = saved?.version === draft.version;
    const picker = useRef<HTMLSelectElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const descriptionId = useId();
    useLayoutEffect(() => {
        const element = dialog.current;
        if (confirm === "delete" && canDelete) {
            element?.showModal();
        } else if (element?.open) {
            element.close();
            // A completed deletion removes the original trigger.
            if (!draft.version) {
                picker.current?.focus();
            }
        }
    }, [confirm, canDelete, draft.version]);
    const getSavedStatus = () => {
        if (dirty) {
            return "Unsaved changes";
        }
        if (draft.version) {
            return "Saved on this device.";
        }
        return "New resume";
    };

    return (
        <>
            <div className="rv-top">
                <h1>Resumes</h1>
                <div className="rv-controls cp-editor">
                    <label>
                        Saved version
                        <select
                            ref={picker}
                            disabled={busy}
                            value={draft.version ? draft.id + ":" + (restoredFrom ?? draft.version) : ""}
                            onChange={(e) => void selectVersion(e.target.value)}
                        >
                            <option value="">New resume</option>
                            {versions.map((item) => (
                                <option
                                    key={item.id + ":" + item.version}
                                    value={item.id + ":" + item.version}
                                >
                                    {item.name} · v{item.version}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Version name
                        <input
                            value={draft.name}
                            disabled={busy}
                            maxLength={120}
                            onChange={(e) => void change({ name: e.target.value })}
                        />
                    </label>
                    <label>
                        Page limit
                        <select
                            value={draft.pages}
                            disabled={busy}
                            onChange={(e) => {
                                const value = e.target.value;
                                if (value === "auto") {
                                    change({ pages: "auto" });
                                } else {
                                    change({ pages: value === "1" ? 1 : 2 });
                                }
                            }}
                        >
                            <option value="auto">Auto</option>
                            <option value="1">One page</option>
                            <option value="2">Two pages</option>
                        </select>
                    </label>
                </div>
                <div className="rv-actions">
                    <SudoButton
                        type="button"
                        isDisabled={!draft.name.trim() || busy}
                        onClick={() => void save(false)}
                    >
                        Save version
                    </SudoButton>
                    {!!draft.version && (
                        <>
                            <button
                                type="button"
                                className="cp-link"
                                disabled={busy}
                                onClick={() => void save(true)}
                            >
                                Save a copy
                            </button>
                            <button
                                type="button"
                                className="cp-link"
                                disabled={busy || !canDelete}
                                onClick={() => void ask("delete")}
                            >
                                Delete resume
                            </button>
                        </>
                    )}
                </div>
            </div>
            <div className="rv-note cp-row">
                <button
                    type="button"
                    className="cp-link"
                    disabled={busy}
                    onClick={() => (dirty ? void ask("close") : void close())}
                >
                    <ArrowLeft size={14} />
                    Back to profile
                </button>
                <small role="status">
                    {restoredFrom !== undefined && (
                        <>
                            Unsaved draft from v{restoredFrom}. Latest saved version is v{draft.version}.{" "}
                        </>
                    )}
                    {notice || (restoredFrom !== undefined ? "Save to create a new revision." : getSavedStatus())}
                </small>
                {confirm && confirm !== "delete" && (
                    <div
                        role="alert"
                        className="cp-actions"
                    >
                        Discard unsaved changes?
                        <button
                            className="cp-link"
                            disabled={busy}
                            onClick={() => void ask(undefined)}
                        >
                            Cancel
                        </button>
                        <button
                            className="cp-link"
                            disabled={busy}
                            onClick={() => void proceed()}
                        >
                            Discard
                        </button>
                    </div>
                )}
            </div>
            <dialog
                ref={dialog}
                className="cp-panel rv-delete"
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                onCancel={(event) => {
                    event.preventDefault();
                    if (!busy) {
                        ask(undefined);
                    }
                }}
            >
                <h2 id={titleId}>Delete this resume and all its revisions?</h2>
                <p id={descriptionId}>
                    <strong>{saved?.name}</strong> · v{saved?.version}
                    <br />
                    {dirty && "Your unsaved changes will also be lost. "}This cannot be undone.
                </p>
                <div className="cp-actions">
                    <SudoButton
                        type="button"
                        variant="outline"
                        isDisabled={busy}
                        onClick={() => void ask(undefined)}
                    >
                        Keep resume
                    </SudoButton>
                    <SudoButton
                        type="button"
                        variant="destructive"
                        isDisabled={busy}
                        onClick={() => void proceed()}
                    >
                        Delete resume
                    </SudoButton>
                </div>
            </dialog>
        </>
    );
}
