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
import type { FeatureRoutes, ShellIPC, Workflow } from "./shell.ts";

export function careerRoutes(ipc: ShellIPC, { getCareer, getKey, pool, record, invalidateTasks }: Workflow) {
    let chatting: AbortController | undefined;
    let checking: AbortController | undefined;
    const cancelChat = () => chatting?.abort();
    const cancelCheck = () => checking?.abort();
    ipc.onReset(cancelChat);
    ipc.onReset(cancelCheck);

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

    async function chat(raw: unknown): Promise<ProfileReply> {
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
    }

    async function checkSelection(raw: unknown): Promise<ProfileCheckResult> {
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
    }

    return {
        requests: {
            "sol:preferences": () => getCareer().preferences(),
            "sol:save-preferences": (input) => {
                if (!getCareer().savePreferences(input)) {
                    return false;
                }
                invalidateTasks();
                return true;
            },
            "career:chat": chat,
            "career:check-profile": checkSelection,
            "career:answers": (change) => {
                try {
                    return getCareer().answers(change);
                } catch {
                    return null;
                }
            },
            "career:read-details": () => {
                try {
                    return getCareer().readDetails();
                } catch {
                    return null;
                }
            },
            "career:save-details": (details) => {
                try {
                    getCareer().saveDetails(details);
                    return true;
                } catch {
                    return false;
                }
            },
            "career:read": () => accessCareer(),
            "career:update": (update: unknown) => accessCareer(update ?? null),
        },
        commands: {
            "career:cancel-chat": cancelChat,
            "career:cancel-check": cancelCheck,
        },
    } satisfies FeatureRoutes;
}
