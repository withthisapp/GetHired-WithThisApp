/**
 * @author GetHired Contributors
 * @package UI Settings
 * @namespace Root
 * @description Index
 */

import { resumeModel, type SettingsAPI, type SettingsResult, type SettingsState } from "@get-hired/agent-settings";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check, KeyRound, LockKeyhole, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Usage } from "./usage.tsx";
import "./settings.css";

const errors = {
    invalidKey: "Enter an API key without spaces or line breaks.",
    storage: "Could not access local settings. Check your device and try again.",
};
const labels = {
    empty: "No key saved",
    configured: "Key saved",
    session: "Session only",
    locked: "Key locked",
    unavailable: "Storage unavailable",
};

export function SettingsPage({
    settings,
    limit,
    changeLimit,
    children,
}: {
    children?: ReactNode;
    settings: SettingsAPI;
    limit: number;
    changeLimit: (value: number) => void;
}) {
    const key = useRef<HTMLInputElement>(null);
    const [data, setData] = useState<SettingsState>();
    const [busy, setBusy] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    async function run(operation: () => Promise<SettingsResult>, message = "") {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const result = await operation();
            if (result.state === "error") {
                setError(errors[result.reason]);
                return;
            }
            setData(result);
            setRemoving(false);
            if (result.state === "configured" || result.state === "empty") {
                setNotice(message);
            }
        } catch {
            setError(errors.storage);
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => {
        void run(settings.read);
    }, [settings]);
    const configured = data?.state === "configured";
    const locked = data?.state === "locked";
    const temporary = data?.state === "session";
    const canSave = configured || data?.state === "empty";
    function applyKey(persist: boolean) {
        const input = key.current;
        if (busy || !input || !input.reportValidity()) {
            return;
        }
        const apiKey = input.value;
        input.value = "";
        if (persist) {
            void run(() => settings.save({ apiKey }), "API key saved on this device.");
        } else {
            void run(() => settings.useForSession({ apiKey }));
        }
    }

    const getKeyLabel = () => {
        if (busy) {
            return "Saving…";
        }
        if (configured) {
            return "Replace key";
        }
        return "Save key";
    };
    return (
        <article className="gh-settings">
            <h1>Settings</h1>
            <p>Manage website accounts and AI features on this device.</p>
            {children}
            <section
                aria-labelledby="ai-heading"
                aria-busy={busy}
            >
                <header>
                    <KeyRound size={21} />
                    <div>
                        <h2 id="ai-heading">OpenAI</h2>
                        <p>Personal API key</p>
                    </div>
                    {data && (
                        <span data-state={data.state}>
                            {(configured || temporary) && <Check size={14} />}
                            {labels[data.state]}
                        </span>
                    )}
                </header>
                <p className="gh-model-note">
                    <strong>{resumeModel.name}</strong> with {resumeModel.reasoning.effort} reasoning effort reviews
                    form suggestions, checks selected bullets, analyzes jobs and drafts answers. GPT-6 Luna classifies
                    fields and ranks relevant bullets. Requests use your OpenAI account.
                </p>
                {temporary && (
                    <div className="gh-settings-message">
                        <p role="status">This key stays in memory until you quit. Any saved key is unchanged.</p>
                        <div className="gh-settings-actions">
                            <SudoButton
                                type="button"
                                variant="outline"
                                isDisabled={busy}
                                onClick={() => void run(settings.endSession)}
                            >
                                Clear session key
                            </SudoButton>
                        </div>
                    </div>
                )}
                {data && !temporary && !removing && (
                    <form
                        autoComplete="off"
                        onSubmit={(event) => {
                            event.preventDefault();
                            applyKey(canSave);
                        }}
                    >
                        <div className="gh-setting">
                            <label htmlFor="ai-key">API key</label>
                            <input
                                id="ai-key"
                                type="password"
                                ref={key}
                                autoComplete="off"
                                spellCheck={false}
                                required
                                disabled={busy}
                                maxLength={1024}
                                placeholder={
                                    configured
                                        ? "Paste a new key to replace the saved one"
                                        : "Paste your OpenAI API key"
                                }
                                onInput={() => {
                                    setNotice("");
                                    setError("");
                                }}
                            />
                        </div>
                        <div className="gh-settings-actions">
                            {configured && (
                                <SudoButton
                                    type="button"
                                    variant="ghost"
                                    className="gh-remove-key"
                                    isDisabled={busy}
                                    onClick={() => {
                                        setNotice("");
                                        setError("");
                                        setRemoving(true);
                                    }}
                                >
                                    <Trash2 size={15} />
                                    Remove key
                                </SudoButton>
                            )}
                            {canSave && (
                                <SudoButton
                                    type="button"
                                    variant="outline"
                                    isDisabled={busy}
                                    onClick={() => void applyKey(false)}
                                >
                                    Use until quit
                                </SudoButton>
                            )}
                            <SudoButton
                                type="submit"
                                isDisabled={busy}
                            >
                                {canSave ? getKeyLabel() : "Use until quit"}
                            </SudoButton>
                        </div>
                    </form>
                )}
                {removing && (
                    <div className="gh-settings-message">
                        <h3>Remove your API key?</h3>
                        <p>This removes the saved key from this device. The key stays active with OpenAI.</p>
                        <div className="gh-settings-actions">
                            <SudoButton
                                type="button"
                                variant="outline"
                                isDisabled={busy}
                                onClick={() => {
                                    setRemoving(false);
                                    setError("");
                                }}
                            >
                                Cancel
                            </SudoButton>
                            <SudoButton
                                type="button"
                                variant="destructive"
                                isDisabled={busy}
                                onClick={() => void run(settings.remove, "Local key removed.")}
                            >
                                Confirm removal
                            </SudoButton>
                        </div>
                    </div>
                )}
                {!canSave && !temporary && !removing && (
                    <div className="gh-settings-message">
                        {data && (
                            <p role="alert">
                                {locked
                                    ? "Your saved key is locked. Use a temporary key above or retry after unlocking your system key store."
                                    : "You can use a temporary key while secure storage is unavailable."}
                            </p>
                        )}
                        {!data && busy && <p role="status">Reading local settings…</p>}
                        {(data || error) && (
                            <div className="gh-settings-actions">
                                {locked && (
                                    <SudoButton
                                        type="button"
                                        variant="ghost"
                                        className="gh-remove-key"
                                        isDisabled={busy}
                                        onClick={() => void setRemoving(true)}
                                    >
                                        Remove key
                                    </SudoButton>
                                )}
                                <SudoButton
                                    type="button"
                                    variant="outline"
                                    isDisabled={busy}
                                    onClick={() => void run(settings.retry)}
                                >
                                    Retry
                                </SudoButton>
                            </div>
                        )}
                    </div>
                )}
                {error && (
                    <p
                        role="alert"
                        className="gh-settings-error"
                    >
                        {error}
                    </p>
                )}
                {notice && (
                    <p
                        role="status"
                        className="gh-settings-notice"
                    >
                        {notice}
                    </p>
                )}
            </section>
            <div className="gh-settings-privacy">
                <LockKeyhole size={16} />
                <p>
                    Use until quit skips system storage. Saved keys are encrypted on this device. Neither option makes
                    an API request.
                </p>
            </div>
            <section>
                <header>
                    <div>
                        <h2>Background tasks</h2>
                        <p>Limit simultaneous AI tasks across all tabs.</p>
                    </div>
                </header>
                <label className="gh-concurrency">
                    Maximum concurrent tasks
                    <select
                        value={limit}
                        onChange={(event) => void changeLimit(Number(event.target.value))}
                    >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                            <option
                                key={n}
                                value={n}
                            >
                                {n === 3 ? "3 (default)" : n}
                            </option>
                        ))}
                    </select>
                </label>
                <p>
                    {limit > 1 ? "One slot stays available for foreground requests." : "Tasks run one at a time."}{" "}
                    Higher limits can increase API usage.
                </p>
            </section>
            <Usage settings={settings} />
        </article>
    );
}
