/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Toolbar
 */

import { ArrowLeft } from "lucide-react";
import { SudoButton } from "@sudoui-react/button/styled";
import type { VersionEditor } from "./use-versions.ts";

export function VersionToolbar({ editor }: { editor: VersionEditor }) {
    const {
        draft,
        versions,
        notice,
        dirty,
        busy,
        confirm,
        ask,
        save,
        proceed,
        selectVersion,
        savePageLimit,
        change,
        defaultPages,
        close,
    } = editor;
    const getPagesLabel = () => {
        if (draft.pages === "auto") {
            return "Auto";
        }
        if (draft.pages === 1) {
            return "one page";
        }
        return "two pages";
    };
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
                            disabled={busy}
                            value={draft.version ? draft.id + ":" + draft.version : ""}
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
                                disabled={busy}
                                onClick={() => void ask("delete")}
                            >
                                Delete version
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
                {draft.pages === defaultPages ? (
                    <small>Default page limit</small>
                ) : (
                    <button
                        className="cp-link"
                        type="button"
                        disabled={busy}
                        onClick={() => void savePageLimit()}
                    >
                        Make {getPagesLabel()} the default
                    </button>
                )}
                <small role="status">{notice || getSavedStatus()}</small>
                {confirm && (
                    <div
                        role="alert"
                        className="cp-actions"
                    >
                        {confirm === "delete" ? "Delete this version?" : "Discard unsaved changes?"}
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
                            {confirm === "delete" ? "Delete" : "Discard"}
                        </button>
                    </div>
                )}
            </div>
        </>
    );
}
