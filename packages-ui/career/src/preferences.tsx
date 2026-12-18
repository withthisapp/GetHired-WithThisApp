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
                <label className="cp-check">
                    <input
                        type="checkbox"
                        checked={draft.optimize}
                        onChange={(e) => void edit({ optimize: e.target.checked })}
                    />
                    Optimize layout automatically
                </label>
                <small>
                    Auto chooses one or two pages locally. This limit applies to new resumes and new job analyses.
                </small>
                <label className="cp-check">
                    <input
                        type="checkbox"
                        checked={draft.prepare}
                        onChange={(e) => void edit({ prepare: e.target.checked })}
                    />
                    Prepare applications automatically
                </label>
                <small>
                    On supported job sites, send detected postings and confirmed experience to OpenAI while browsing. Up
                    to four paid requests per new job. This setting only prepares materials. Store job materials
                    locally. Turn off to use manual review.
                </small>
                <strong>Application autofill</strong>
                <small>
                    Automatic starts on Workday, Greenhouse, Lever and Ashby can send job descriptions, eligible
                    questions, Luna step signals, matching labels, the context below and confirmed experience to OpenAI.
                    Usage charges may apply. Sites can save fields and files immediately. You always submit the
                    application yourself.
                </small>
                {(
                    [
                        ["autoStart", "Start autofill on supported application forms"],
                        ["upload", "Attach the generated PDF to empty resume fields"],
                        ["autoNext", "Continue to the next numbered step when complete"],
                        [
                            "learn",
                            "Remember ordinary answers and missing personal details automatically on this device",
                        ],
                        ["reuse", "Reuse ordinary answers for exact and AI-verified equivalent questions"],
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
                    When Review &amp; fill is open, supported website edits can also be remembered. Manage saved answers
                    in Application preferences. Reuse also controls automatic answers configured in My details.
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
                <small>Sent with each draft request. Include tone and priorities only. Keep private details out.</small>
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
