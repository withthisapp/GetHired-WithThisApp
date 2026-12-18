/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Career
 */

import { AssistantError } from "@get-hired/agent-assistant/service";
import { chatWithProfile, checkProfile } from "@get-hired/agent-assistant/profile";
import {
    profileChatSchema,
    profileCheckSchema,
    type ProfileReply,
    type CareerResult,
    type ProfileCheckResult,
} from "@get-hired/career-profile";
import type { ShellIPC, Workflow } from "./shell.ts";

export function registerCareer(ipc: ShellIPC, { getCareer, getKey, pool, record, invalidateTasks }: Workflow) {
    let chatting: AbortController | undefined;
    ipc.handle("career:chat", async (raw): Promise<ProfileReply> => {
        const input = profileChatSchema.safeParse(raw);
        if (!input.success || chatting) {
            return { ok: false, message: "Check your message or wait for the current reply." };
        }
        const controller = (chatting = new AbortController());
        try {
            const store = getCareer();
            const profile = store.read();
            const check = () => {
                if (store.revision() !== profile.revision) {
                    throw new AssistantError("Profile changed. Send your message again.");
                }
            };
            return await pool.run(
                { label: "Profile chat", priority: 1, controller, revision: profile.revision },
                (ticket) => chatWithProfile({ ...ticket, key: getKey, record, check }, profile, input.data),
            );
        } catch (error) {
            const getChatMessage = () => {
                if (controller.signal.aborted) {
                    return "Chat cancelled.";
                }
                if (error instanceof AssistantError) {
                    return error.message;
                }
                return "Could not get a reply. Please try again.";
            };
            return {
                ok: false,
                message: getChatMessage(),
            };
        } finally {
            chatting = undefined;
        }
    });
    ipc.handle("career:cancel-chat", () => {
        chatting?.abort();
    });
    ipc.onReset(() => chatting?.abort());

    let checking: AbortController | undefined;
    ipc.handle("career:check-profile", async (raw): Promise<ProfileCheckResult> => {
        const input = profileCheckSchema.safeParse(raw);
        if (!input.success) {
            return { ok: false, message: "Invalid profile selection." };
        }
        const controller = new AbortController();
        if (input.data.mode !== "local") {
            if (checking) {
                return { ok: false, message: "A profile check is already running." };
            }
            checking = controller;
        }
        try {
            const store = getCareer();
            const profile = store.read();
            const check = () => {
                if (store.revision() !== profile.revision) {
                    throw new AssistantError("Profile changed. Reload it and try again.");
                }
            };
            const client = { key: getKey, signal: controller.signal, record, check };
            const questions =
                input.data.mode === "local"
                    ? await checkProfile(client, profile, input.data)
                    : await pool.run(
                          { label: "Profile questions", priority: 3, controller, revision: profile.revision },
                          (ticket) => checkProfile({ ...client, ...ticket }, profile, input.data),
                      );
            return { ok: true, questions };
        } catch (error) {
            const getCheckMessage = () => {
                if (controller.signal.aborted) {
                    return "Profile check cancelled.";
                }
                if (error instanceof AssistantError) {
                    return error.message;
                }
                return "Could not check this profile. Try again.";
            };
            return {
                ok: false,
                message: getCheckMessage(),
            };
        } finally {
            if (checking === controller) {
                checking = undefined;
            }
        }
    });
    ipc.handle("career:cancel-check", () => {
        checking?.abort();
    });
    function accessCareer(update?: unknown): CareerResult {
        try {
            if (update === undefined) {
                return { ok: true, profile: getCareer().read() };
            }
            const result = getCareer().update(update);
            if (result.ok) {
                invalidateTasks();
            }
            return result;
        } catch {
            return { ok: false, reason: "unavailable" };
        }
    }
    ipc.handle("career:answers", (change) => {
        try {
            return getCareer().answers(change);
        } catch {
            return null;
        }
    });
    ipc.handle("career:read-details", (legacy) => {
        try {
            return getCareer().readDetails(legacy);
        } catch {
            return null;
        }
    });
    ipc.handle("career:save-details", (details) => {
        try {
            getCareer().saveDetails(details);
            return true;
        } catch {
            return false;
        }
    });
    ipc.handle("career:read", () => accessCareer());
    ipc.handle("career:update", (update) => accessCareer(update ?? null));
    ipc.onReset(() => checking?.abort());
}
