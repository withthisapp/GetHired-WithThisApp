/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Resume
 */

import { AssistantError, suggestFit } from "@get-hired/agent-assistant/service";
import type { BrowserWindow } from "electron";
import { compose, fitSchema } from "@get-hired/career-profile/resume";
import { renderResume } from "../resume.ts";
import type { ShellIPC, Workflow } from "./shell.ts";

export function registerResume(
    ipc: ShellIPC,
    win: BrowserWindow,
    { getCareer, getKey, pool, record, invalidateTasks }: Workflow,
) {
    let fitting: AbortController | undefined;
    ipc.handle("resume:cancel-fit", () => {
        fitting?.abort();
    });
    ipc.handle("resume:fit", async (raw) => {
        const input = fitSchema.safeParse(raw);
        if (!input.success || fitting) {
            return { error: "Check the selection or wait for the current request." };
        }
        const controller = (fitting = new AbortController());
        try {
            const store = getCareer();
            const profile = store.read();
            const check = () => {
                if (profile.revision !== store.revision()) {
                    throw new AssistantError("Profile changed. Review your selection.");
                }
            };
            return await pool.run(
                { label: "Resume layout", priority: 1, controller, revision: profile.revision },
                (ticket) => suggestFit({ ...ticket, key: getKey, record, check }, profile, input.data),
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
    });
    ipc.handle("resume:render", async (input, format) => {
        if (!["preview", "pdf", "docx", "tex", "zip"].includes(format)) {
            return { error: "Invalid request." };
        }
        try {
            const store = getCareer();
            const data = compose(input, store.read(), store.readDetails());
            return await renderResume(win, data, input.name, format);
        } catch {
            return { error: "Could not render or save. Check the selection, version name and file permissions." };
        }
    });
    ipc.handle("resume:preferences", () => getCareer().preferences());
    ipc.handle("resume:save-preferences", (input) => {
        if (!getCareer().savePreferences(input)) {
            return false;
        }
        invalidateTasks();
        return true;
    });
    ipc.handle("resume:versions", () => getCareer().versions());
    ipc.handle("resume:save", (input) => {
        try {
            return getCareer().saveVersion(input);
        } catch {
            return null;
        }
    });
    ipc.handle(
        "resume:remove",
        (id, version) =>
            typeof id === "string" && Number.isSafeInteger(version) && getCareer().removeVersion(id, version),
    );

    ipc.onReset(() => fitting?.abort());
}
