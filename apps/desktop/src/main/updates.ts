/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Updates
 */

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { UpdateCommand, UpdateState } from "@get-hired/browser-core";
import { backupForUpdate } from "./backup.ts";
import type { Pool } from "./pool.ts";

interface Updater {
    autoDownload: boolean;
    autoInstallOnAppQuit: boolean;
    channel: string | null;
    allowPrerelease: boolean;
    allowDowngrade: boolean;
    checkForUpdates(): Promise<{
        isUpdateAvailable: boolean;
        updateInfo: { version: string; releaseNotes?: unknown };
    } | null>;
    downloadUpdate(): Promise<string[]>;
    quitAndInstall(): void;
}

export function createUpdates(
    directory: string,
    { version, build }: Pick<UpdateState, "version" | "build">,
    updater: Updater | undefined,
    pool: Pick<Pool, "beginUpdate" | "cancelUpdate">,
    send: (state: UpdateState) => void,
) {
    const file = join(directory, "updates.json");
    const state: UpdateState = {
        version,
        build,
        automatic: true,
        channel: version.includes("-beta.") ? "beta" : "stable",
        phase: updater ? "idle" : "disabled",
    };
    try {
        if (existsSync(file)) {
            const data = JSON.parse(readFileSync(file, "utf8"));
            state.automatic = data.automatic === true;
            if (data.channel === "stable" || data.channel === "beta") {
                state.channel = data.channel;
            }
            if (Number.isSafeInteger(data.checked)) {
                state.checked = data.checked;
            }
        }
    } catch {
        state.automatic = false;
    }
    if (updater) {
        updater.autoDownload = false;
        updater.autoInstallOnAppQuit = false;
    }
    function save() {
        const { automatic, channel, checked } = state;
        writeFileSync(file + ".tmp", JSON.stringify({ automatic, channel, checked }));
        renameSync(file + ".tmp", file);
    }
    function publish(changes: Partial<UpdateState> = {}) {
        Object.assign(state, changes);
        send({ ...state });
    }
    async function run(command: UpdateCommand | null) {
        if (!updater || !command || ["checking", "downloading", "installing"].includes(state.phase)) {
            return;
        }
        if (command.action === "automatic" || command.action === "channel") {
            const previous = { ...state };
            if (command.action === "automatic" && typeof command.enabled === "boolean") {
                state.automatic = command.enabled;
            } else if (command.action === "channel" && ["stable", "beta"].includes(command.channel)) {
                state.channel = command.channel;
                state.phase = "idle";
                Object.assign(state, { checked: undefined, target: undefined, notes: undefined, progress: undefined });
            } else {
                return;
            }
            try {
                save();
                publish({ error: undefined });
            } catch {
                publish({ ...previous, error: "Could not save update preferences." });
            }
            return;
        }
        if (command.action === "check") {
            publish({ phase: "checking", error: undefined, notes: undefined, target: undefined, progress: undefined });
            try {
                updater.channel = state.channel === "beta" ? "beta" : "latest";
                updater.allowPrerelease = state.channel === "beta";
                // Setting a channel can enable downgrades in electron-updater.
                updater.allowDowngrade = false;
                const result = await updater.checkForUpdates();
                if (!result) {
                    throw new Error("Unavailable");
                }
                const { version: targetVersion, releaseNotes } = result.updateInfo;
                const allowed =
                    /^\d+\.\d+\.\d+$/.test(targetVersion) ||
                    (state.channel === "beta" && /^\d+\.\d+\.\d+-beta\.\d+$/.test(targetVersion));
                state.checked = Date.now();
                try {
                    save();
                } catch {
                    state.error = "Could not save the check time.";
                }
                if (result.isUpdateAvailable && allowed) {
                    publish({
                        phase: "available",
                        target: targetVersion,
                        notes:
                            typeof releaseNotes === "string"
                                ? releaseNotes
                                      .replace(/<[^>]+>/g, " ")
                                      .trim()
                                      .slice(0, 3000)
                                : undefined,
                    });
                } else {
                    publish({ phase: "current" });
                }
            } catch {
                publish({ phase: "error", error: "Could not check for updates. Try again later." });
            }
        } else if (command.action === "download" && state.phase === "available") {
            publish({ phase: "downloading", progress: 0, error: undefined });
            try {
                await updater.downloadUpdate();
                publish({ phase: "ready", progress: 100 });
            } catch {
                publish({ phase: "error", error: "The update could not be downloaded or verified. Check again." });
            }
        } else if (command.action === "install" && state.phase === "ready") {
            if (!pool.beginUpdate()) {
                return void publish({ error: "Finish or cancel queued and running tasks before restarting." });
            }
            publish({ phase: "installing", error: undefined });
            try {
                backupForUpdate(directory);
            } catch {
                pool.cancelUpdate();
                return void publish({
                    phase: "ready",
                    error: "Backup failed or the database version is unsupported. Check your profile before updating.",
                });
            }
            try {
                updater.quitAndInstall();
            } catch {
                failed();
            }
        }
    }
    function failed() {
        if (state.phase === "installing") {
            pool.cancelUpdate();
            publish({ phase: "error", error: "Installation failed. Check for updates again." });
        }
    }
    function progress(percent: number) {
        if (state.phase === "downloading") {
            publish({ progress: Math.round(percent) });
        }
    }
    return {
        run,
        publish,
        progress,
        failed,
        get automatic() {
            return state.automatic;
        },
    };
}
