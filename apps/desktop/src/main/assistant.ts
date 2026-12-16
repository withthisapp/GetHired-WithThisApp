/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import type { Result } from "@get-hired/agent-assistant";
import { AssistantError, requestSchema, runAssistant, stale } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { CareerProfile } from "@get-hired/career-profile";
import type { WebContents } from "electron";
import { inspectPage } from "./page.ts";

export function createAssistant(active: () => WebContents | undefined, key: () => Promise<string | undefined>,
    career: () => { read(): CareerProfile; revision(): number }, record: (event: UsageEvent) => void) {
    let pending: AbortController | undefined;
    function cancel() {
        pending?.abort();
        pending = undefined;
    }
    async function run(raw: unknown): Promise<Result> {
        const parsed = requestSchema.safeParse(raw);
        const page = active();
        if (!parsed.success || !page || page.isDestroyed()) return { kind: "error", message: stale };
        const request = parsed.data;
        const url = page.getURL();
        const controller = new AbortController();
        let revision: number | undefined;
        function snapshot() {
            const profile = career().read();
            revision = profile.revision;
            return profile;
        }
        const check = () => {
            if (active() !== page || page.isDestroyed() || page.getURL() !== url || page.isLoadingMainFrame()) {
                throw new AssistantError(stale);
            }
            if (revision !== undefined && career().revision() !== revision) {
                throw new AssistantError("Profile changed. Run the request again.");
            }
        };
        try {
            // Background scans may overlap a foreground action, but cannot replace its cancellation handle.
            if (request.action !== "scan") {
                if (pending) throw new AssistantError("Wait for the current request to finish.");
                pending = controller;
            }
            return await runAssistant({ key, signal: controller.signal, record, check }, request, {
                inspectFields: () => inspectPage(page, { action: "scan" }),
                readJob: () => inspectPage(page, { action: "job" }),
                fillField: request.action === "fill" ? () => inspectPage(page, request) : undefined,
            }, snapshot);
        } catch (error) {
            return { kind: "error", message: error instanceof AssistantError ? error.message :
                "Could not read the page or validate the response. Try again." };
        } finally {
            if (pending === controller) pending = undefined;
        }
    }
    return { run, cancel };
}
