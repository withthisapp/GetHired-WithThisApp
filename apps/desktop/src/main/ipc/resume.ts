/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Resume
 */

import { AssistantError, suggestFit } from "@get-hired/agent-assistant/service";
import type { BrowserWindow } from "electron";
import { compose, fitSchema } from "@get-hired/career-profile/resume";
import { documentRenderer, renderResume } from "../resume.ts";
import type { FeatureRoutes, RequestHandler, ShellIPC, Workflow } from "./shell.ts";

export function resumeRoutes(
    ipc: ShellIPC,
    win: BrowserWindow,
    { getCareer, getKey, pool, record, invalidateTasks }: Workflow,
) {
    let fitting: AbortController | undefined;

    const cancelFit = () => fitting?.abort();
    ipc.onReset(cancelFit);

    const fit: RequestHandler<"resume:fit"> = async (raw) => {
        const input = fitSchema.safeParse(raw);
        if (!input.success || fitting) {
            return { error: "Check the selection or wait for the current request." };
        }
        const controller = (fitting = new AbortController());
        try {
            const store = getCareer();
            const profile = store.read();
            const { sectionOrder } = store.preferences();
            const check = () => {
                if (sectionOrder !== store.preferences().sectionOrder) {
                    throw new AssistantError("Section order changed. Request suggestions again.");
                }
                if (profile.revision !== store.revision()) {
                    throw new AssistantError("Profile changed. Review your selection.");
                }
            };
            return await pool.run(
                { label: "Resume layout", priority: 1, controller, revision: profile.revision },
                (ticket) =>
                    suggestFit(
                        { ...ticket, key: getKey, record, check },
                        profile,
                        input.data,
                        sectionOrder,
                        documentRenderer(win)(profile, store.readDetails()),
                    ),
            );
        } catch (error) {
            return {
                error:
                    error instanceof AssistantError
                        ? error.message
                        : "Could not optimize this resume. Check your selection.",
            };
        } finally {
            fitting = undefined;
        }
    };

    const render: RequestHandler<"resume:render"> = async (input, format) => {
        if (!["preview", "pdf", "docx", "tex", "zip"].includes(format)) {
            return { error: "Invalid request." };
        }
        try {
            const store = getCareer();
            const data = compose(input, store.read(), store.readDetails());
            return await renderResume(win, data, input.name, format);
        } catch {
            return {
                error: "Could not render or save. Check the selection, version name and file permissions.",
            };
        }
    };

    return {
        requests: {
            "resume:fit": fit,
            "resume:render": render,
            "resume:preferences": () => getCareer().preferences(),
            "resume:save-preferences": (input) => {
                if (!getCareer().savePreferences(input)) {
                    return false;
                }
                invalidateTasks();
                return true;
            },
            "resume:versions": () => getCareer().versions(),
            "resume:save": (input) => {
                try {
                    return getCareer().saveVersion(input);
                } catch {
                    return null;
                }
            },
            "resume:remove": (id, version) =>
                typeof id === "string" && Number.isSafeInteger(version) && getCareer().removeVersion(id, version),
        },
        commands: {
            "resume:cancel-fit": cancelFit,
        },
    } satisfies FeatureRoutes;
}
