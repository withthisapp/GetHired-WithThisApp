/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Updates
 */

import type { BrowserAPI, UpdateState } from "@get-hired/browser-core";
import { SudoButton } from "@sudoui-react/button/styled";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

const status = {
    disabled: "Local build",
    idle: "Not checked",
    checking: "Checking…",
    current: "Up to date",
    available: "Update available",
    downloading: "Downloading",
    ready: "Ready to install",
    installing: "Preparing restart…",
    error: "Update failed",
};

export function Updates({
    browser,
    state,
    busy,
}: {
    browser: Pick<BrowserAPI, "update">;
    state: UpdateState;
    busy: boolean;
}) {
    const [confirm, setConfirm] = useState(false);
    const { phase, channel, automatic, target, notes, error } = state;
    const working = ["checking", "downloading", "installing"].includes(phase);
    const getUpdateActions = () => {
        if (phase === "available") {
            return (
                <SudoButton
                    type="button"
                    onClick={() => void browser.update({ action: "download" })}
                >
                    Download update
                </SudoButton>
            );
        }
        if (phase === "ready") {
            return (
                <>
                    {confirm && (
                        <SudoButton
                            variant="outline"
                            type="button"
                            onClick={() => void setConfirm(false)}
                        >
                            Later
                        </SudoButton>
                    )}
                    <SudoButton
                        type="button"
                        isDisabled={busy}
                        onClick={() => {
                            if (confirm) {
                                browser.update({ action: "install" });
                            }
                            setConfirm(!confirm);
                        }}
                    >
                        {confirm ? "Confirm restart" : "Restart & install"}
                    </SudoButton>
                </>
            );
        }
        return (
            <SudoButton
                type="button"
                onClick={() => void browser.update({ action: "check" })}
            >
                Check for updates
            </SudoButton>
        );
    };
    return (
        <section aria-labelledby="about-heading">
            <header>
                <RefreshCw size={21} />
                <div>
                    <h2 id="about-heading">About &amp; updates</h2>
                    <p>
                        Get Hired · Version {state.version} · Build {state.build}
                    </p>
                </div>
                <span role="status">
                    {status[phase]}
                    {phase === "downloading" && " " + state.progress + "%"}
                </span>
            </header>
            {phase === "disabled" ? (
                <p className="gh-model-note">Automatic updates are available in release builds.</p>
            ) : (
                <>
                    <label className="gh-concurrency">
                        Automatically check for updates on startup
                        <input
                            type="checkbox"
                            disabled={working}
                            checked={automatic}
                            onChange={(e) => void browser.update({ action: "automatic", enabled: e.target.checked })}
                        />
                    </label>
                    <label className="gh-concurrency">
                        Update channel
                        <select
                            disabled={working}
                            value={channel}
                            onChange={(e) => {
                                setConfirm(false);
                                browser.update({
                                    action: "channel",
                                    channel: e.target.value === "beta" ? "beta" : "stable",
                                });
                            }}
                        >
                            <option value="stable">Stable</option>
                            <option value="beta">Beta</option>
                        </select>
                    </label>
                    {channel === "beta" && (
                        <p>Beta includes preview releases. Switching back waits for a newer stable version.</p>
                    )}
                    {state.checked && <p>Last checked {new Date(state.checked).toLocaleString()}</p>}
                    {target && (
                        <div className="gh-settings-message">
                            <h3>Get Hired {target}</h3>
                            {notes && <p className="gh-release-notes">{notes}</p>}
                        </div>
                    )}
                    {phase === "ready" &&
                        (busy ? (
                            <p role="status">Finish or cancel background tasks before restarting.</p>
                        ) : (
                            confirm && (
                                <p role="alert">
                                    Save your work first. Restarting can discard drafts and unsent application answers.
                                    A local database backup will be created before installation.
                                </p>
                            )
                        ))}
                    {error && (
                        <p
                            role="alert"
                            className="gh-settings-error"
                        >
                            {error}
                        </p>
                    )}
                    {!working && <div className="gh-settings-actions">{getUpdateActions()}</div>}
                </>
            )}
        </section>
    );
}
