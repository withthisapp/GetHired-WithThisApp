/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Assistant
 */

import type { openUsageStore } from "@get-hired/agent-settings/usage";
import type { TaskCommand } from "@get-hired/browser-core";
import type { Preparation } from "../preparation.ts";
import type { createAssistant } from "../assistant.ts";
import type { Pool } from "../pool.ts";
import type { FeatureRoutes, ShellIPC } from "./shell.ts";

export function assistantRoutes(
    ipc: ShellIPC,
    assistant: ReturnType<typeof createAssistant>,
    pool: Pool,
    preparation: Preparation,
    getUsage: () => ReturnType<typeof openUsageStore>,
    publishTasks: () => void,
) {
    ipc.onReset(assistant.cancel);

    function task(command: TaskCommand | null) {
        if (!command) {
            return;
        }
        switch (command.action) {
            case "cancel":
            case "retry":
                if (typeof command.id !== "string") {
                    return;
                }
                if (command.action === "cancel") {
                    pool.cancel(command.id);
                } else {
                    preparation.retry(command.id);
                }
                return;
            case "limit":
                pool.limit(command.limit);
                break;
            case "pause":
            case "resume":
                pool.pause(command.action === "pause");
                break;
            default:
                return;
        }
        const { limit, paused } = pool.snapshot();
        try {
            getUsage().configureTasks(limit, paused);
        } catch {
            console.warn("Could not save task settings.");
        }
    }

    return {
        requests: {
            "assistant:track": assistant.track,
            "assistant:run": async (request, automaticJob) => {
                const { result, ...usage } = await pool.measure(() => assistant.run(request, automaticJob));
                return usage.requests ? { ...result, ...usage } : result;
            },
        },
        commands: {
            "tasks:command": task,
            "assistant:cancel": assistant.cancel,
        },
        snapshots: {
            tasks: publishTasks,
        },
    } satisfies FeatureRoutes;
}
