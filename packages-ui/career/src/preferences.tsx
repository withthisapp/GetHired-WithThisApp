/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Preferences
 */

import type { Preferences } from "@get-hired/career-profile/resume";
import { useEffect, useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";

export function ResumePreferences({
    value,
    save,
}: {
    value: Preferences;
    save: (next: Preferences) => Promise<boolean>;
}) {
    const [draft, set] = useState(value);
    const [status, notify] = useState("");
    const [busy, lock] = useState(false);
    useEffect(() => {
        set((previous) => ({ ...previous, pages: value.pages }));
    }, [value.pages]);
    function edit(patch: Partial<Preferences>) {
        set({ ...draft, ...patch });
        notify("");
    }
    const getPagesLabel = () => {
        if (value.pages === "auto") {
            return "Auto";
        }
        if (value.pages === 1) {
            return "One page";
        }
        return "Two pages";
    };
    return (
        <details className="cp-panel cp-defaults">
            <summary>
                Resume preferences{" "}
                <small>
                    {getPagesLabel()} · {value.template} · {value.paper}
                </small>
            </summary>
            <fieldset
                className="cp-editor"
                disabled={busy}
            >
                <label>
                    Preferred length
                    <select
                        value={draft.pages}
                        onChange={(e) => {
                            const getPageLimit = () => {
                                if (e.target.value === "auto") {
                                    return "auto";
                                }
                                if (e.target.value === "1") {
                                    return 1;
                                }
                                return 2;
                            };
                            return void edit({ pages: getPageLimit() });
                        }}
                    >
                        <option value="auto">Auto</option>
                        <option value="1">One page</option>
                        <option value="2">Two pages</option>
                    </select>
                </label>
                <label>
                    Default template
                    <select
                        value={draft.template}
                        onChange={(e) => void edit({ template: e.target.value as Preferences["template"] })}
                    >
                        <option>Classic</option>
                        <option>Modern</option>
                        <option>Compact</option>
                    </select>
                </label>
                <label>
                    Paper size
                    <select
                        value={draft.paper}
                        onChange={(e) => void edit({ paper: e.target.value === "A4" ? "A4" : "Letter" })}
                    >
                        <option>Letter</option>
                        <option>A4</option>
                    </select>
                </label>
                <label>
                    Section order
                    <select
                        value={draft.sectionOrder}
                        onChange={(e) => void edit({ sectionOrder: e.target.value === "fixed" ? "fixed" : "auto" })}
                    >
                        <option value="auto">Let Sol choose for each job</option>
                        <option value="fixed">Fixed (Experience first)</option>
                    </select>
                </label>
                <label className="cp-check">
                    <input
                        type="checkbox"
                        checked={draft.optimize}
                        onChange={(e) => void edit({ optimize: e.target.checked })}
                    />
                    Optimize layout automatically
                </label>
                <strong>Application autofill</strong>
                <label className="cp-check">
                    <input
                        type="checkbox"
                        checked={!!draft.applyOnOpen}
                        onChange={(event) => void edit({ applyOnOpen: event.target.checked })}
                    />
                    Fill applications when I open a job
                </label>
                <small>
                    Workday, Greenhouse, Lever and Ashby · Fills empty fields, prepares requested documents and advances
                    completed steps. Sites may save answers and uploads immediately. You submit. OpenAI charges may
                    apply.
                </small>
                <details>
                    <summary>More options</summary>
                    <label className="cp-check">
                        <input
                            type="checkbox"
                            checked={draft.prepare}
                            onChange={(e) => void edit({ prepare: e.target.checked })}
                        />
                        Prepare applications automatically
                    </label>
                    <small>Includes background tabs. Up to 19 OpenAI requests per new job.</small>
                    <strong>Independent form settings</strong>
                    {(
                        [
                            ["autoStart", "Start autofill on supported application forms"],
                            ["upload", "Attach the generated PDF to empty resume fields"],
                            ["autoNext", "Continue to the next numbered step when complete"],
                            ["learn", "Remember my answers, missing details and writing edits locally"],
                            ["reuse", "Reuse matching answers and let Sol consult prior writing edits"],
                        ] as const
                    ).map(([key, label]) => (
                        <label
                            key={key}
                            className="cp-check"
                        >
                            <input
                                type="checkbox"
                                checked={!!draft[key]}
                                onChange={(e) => void edit({ [key]: e.target.checked })}
                            />
                            {label}
                        </label>
                    ))}
                    <small>
                        Job-specific answers can include work authorization and availability. Manage them in My details.
                        Reuse also enables automatic answer rules.
                    </small>
                    <label>
                        Context for Sol answers
                        <textarea
                            rows={3}
                            maxLength={2000}
                            value={draft.answerContext ?? ""}
                            placeholder="Use concise English and emphasize backend work."
                            onChange={(e) => void edit({ answerContext: e.target.value })}
                        />
                    </label>
                    <small>Sent with each draft. Omit private details.</small>
                </details>
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={busy}
                    onClick={() => {
                        void (async () => {
                            lock(true);
                            notify(
                                (await save(draft).catch(() => false))
                                    ? "Preferences saved."
                                    : "Could not save preferences.",
                            );
                            lock(false);
                        })().catch(reportError);
                    }}
                >
                    Save preferences
                </SudoButton>
                {status && <small role="status">{status}</small>}
            </fieldset>
        </details>
    );
}
