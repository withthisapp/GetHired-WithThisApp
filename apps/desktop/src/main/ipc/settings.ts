/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Settings
 */

import type { createSettingsStore } from "@get-hired/agent-settings/store";
import type { openUsageStore } from "@get-hired/agent-settings/usage";
import type { ShellIPC } from "./shell.ts";

export function registerSettings(
    ipc: ShellIPC,
    settings: ReturnType<typeof createSettingsStore>,
    getUsage: () => ReturnType<typeof openUsageStore>,
) {
    ipc.handle("ai:settings", (request) => settings(request));

    ipc.handle("ai:usage", (since) => {
        if (!Number.isSafeInteger(since) || since < 0) {
            return null;
        }
        try {
            return getUsage().summary(since);
        } catch {
            return null;
        }
    });
}
