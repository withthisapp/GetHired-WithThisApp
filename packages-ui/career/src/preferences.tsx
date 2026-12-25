/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Preferences
 */

import type { Preferences } from "@get-hired/career-profile";
import { useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";

const modes = {
    manual: "Start each task yourself. You can allow documents for a single application.",
    prepare: "Prepare materials for recognized jobs in the active tab. You decide when to fill the form.",
    apply: "Open supported applications, fill empty fields, attach requested resumes and advance completed steps. Sites may save changes immediately. Only you submit.",
};
const memoryModes = {
    both: "Learn and reuse",
    learn: "Learn only",
    reuse: "Reuse only",
    off: "Off",
};

export function SolPreferences({ value, save }: { value: Preferences; save: (next: Preferences) => Promise<boolean> }) {
    const [draft, set] = useState(value);
    const [status, notify] = useState("");
    const [busy, lock] = useState(false);
    const { documents } = draft;
    function edit(patch: Partial<Preferences>) {
        set({ ...draft, ...patch });
        notify("");
    }
    function materials(patch: Partial<Preferences["documents"]>) {
        edit({ documents: { ...documents, ...patch } });
    }
    async function commit() {
        lock(true);
        const next = { ...draft, writing: draft.writing.trim(), design: value.design };
        const saved = await save(next).catch(() => false);
        if (saved) {
            set(next);
        }
        notify(saved ? "Preferences saved." : "Could not save preferences.");
        lock(false);
    }
    return (
        <details className="cp-panel cp-defaults">
            <summary>
                Sol preferences <small>{value.autonomy[0]!.toUpperCase() + value.autonomy.slice(1)}</small>
            </summary>
            <fieldset
                className="cp-editor"
                disabled={busy}
            >
                <label>
                    Autonomy
                    <select
                        value={draft.autonomy}
                        aria-describedby="sol-autonomy"
                        onChange={(e) => {
                            const autonomy = e.target.value as Preferences["autonomy"];
                            edit({ autonomy, background: autonomy !== "manual" && draft.background });
                        }}
                    >
                        <option value="manual">Manual</option>
                        <option value="prepare">Prepare</option>
                        <option value="apply">Apply</option>
                    </select>
                </label>
                <small id="sol-autonomy">{modes[draft.autonomy]} OpenAI charges may apply.</small>
                {draft.autonomy !== "manual" && (
                    <>
                        <label className="cp-check">
                            <input
                                type="checkbox"
                                checked={draft.background}
                                onChange={(e) => void edit({ background: e.target.checked })}
                            />
                            Prepare jobs in background tabs
                        </label>
                        {draft.background && (
                            <small>
                                Loaded job tabs can send job descriptions and career evidence to OpenAI. Up to 19
                                requests per new job.
                            </small>
                        )}
                    </>
                )}
                <strong>Documents</strong>
                <label>
                    Resume length
                    <select
                        value={documents.pages}
                        onChange={(e) =>
                            void materials({
                                pages: e.target.value === "auto" ? "auto" : (Number(e.target.value) as 1 | 2),
                            })
                        }
                    >
                        <option value="auto">Auto</option>
                        <option value="1">One page</option>
                        <option value="2">Two pages</option>
                    </select>
                </label>
                <label>
                    Section order
                    <select
                        value={documents.sectionOrder}
                        onChange={(e) =>
                            void materials({ sectionOrder: e.target.value === "fixed" ? "fixed" : "auto" })
                        }
                    >
                        <option value="auto">Let Sol choose for each job</option>
                        <option value="fixed">Fixed (Experience first)</option>
                    </select>
                </label>
                <label>
                    Requested cover letter
                    <select
                        value={documents.letter}
                        onChange={(e) => void materials({ letter: e.target.value as typeof documents.letter })}
                    >
                        <option value="attach">Fill text or attach PDF</option>
                        <option value="preview">Draft for review</option>
                        <option value="skip">Skip</option>
                    </select>
                </label>
                <details>
                    <summary>Optional answers</summary>
                    <label className="cp-check">
                        <input
                            type="checkbox"
                            checked={documents.additional}
                            onChange={(e) => void materials({ additional: e.target.checked })}
                        />
                        Draft and fill additional information with evidence
                    </label>
                </details>
                <label>
                    Memory
                    <select
                        value={draft.memory}
                        aria-describedby="sol-memory"
                        onChange={(e) => void edit({ memory: e.target.value as Preferences["memory"] })}
                    >
                        {Object.entries(memoryModes).map(([key, label]) => (
                            <option
                                key={key}
                                value={key}
                            >
                                {label}
                            </option>
                        ))}
                    </select>
                </label>
                <small id="sol-memory">
                    Learning saves answers and writing edits locally. Reuse allows matching answers, rules and writing
                    preferences. Turning memory off keeps saved records.
                </small>
                <label>
                    Writing preferences
                    <textarea
                        rows={3}
                        maxLength={2000}
                        value={draft.writing}
                        onChange={(e) => void edit({ writing: e.target.value })}
                        placeholder="Keep it concise and highlight engineering decisions."
                    />
                </label>
                <small>Sent to OpenAI with drafts. Leave out private information.</small>
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={busy}
                    onClick={() => void commit()}
                >
                    Save preferences
                </SudoButton>
                {status && <small role="status">{status}</small>}
            </fieldset>
        </details>
    );
}
