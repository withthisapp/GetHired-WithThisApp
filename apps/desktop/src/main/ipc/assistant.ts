/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main_Ipc
 * @description Assistant
 */

import type { openUsageStore } from "@get-hired/agent-settings/usage";
import { type Preparation } from "../preparation.ts";
import type { createAssistant } from "../assistant.ts";
import type { Pool } from "../pool.ts";
import type { ShellIPC } from "./shell.ts";

export function registerAssistant(ipc: ShellIPC, assistant: ReturnType<typeof createAssistant>, pool: Pool,
    preparation: Preparation, getUsage: () => ReturnType<typeof openUsageStore>, publishTasks: () => void) {
    ipc.on("tasks:subscribe", event => { publishTasks(); });
    ipc.on("tasks:command", (event, command) => {
        if (!command) return;
        if (command.action === "limit") pool.limit(command.limit);
        if (command.action === "pause" || command.action === "resume") pool.pause(command.action === "pause");
        if (["limit", "pause", "resume"].includes(command.action)) {
            const { limit, paused } = pool.snapshot();
            try { getUsage().configureTasks(limit, paused); }
            catch { console.warn("Could not save task settings."); }
        }
        if (typeof command.id !== "string") return;
        if (command.action === "cancel") pool.cancel(command.id);
        if (command.action === "retry") preparation.retry(command.id);
    });
    ipc.handle("assistant:track", (event, command) => assistant.track(command));
    ipc.handle("assistant:run", (event, request) => assistant.run(request));
    ipc.on("assistant:cancel", event => { assistant.cancel(); });

    ipc.onReset(assistant.cancel);
}
