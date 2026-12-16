/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import { localMapping, type Field, type Result } from "@get-hired/agent-assistant";
import { AssistantError, matchFields, matchOption, requestSchema, writeWithEvidence } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { CareerProfile } from "@get-hired/career-profile";
import type { WebContents } from "electron";
import { inspectPage } from "./page.ts";

export function createAssistant(active: () => WebContents | undefined, key: () => Promise<string | undefined>,
    profile: () => CareerProfile, record: (event: UsageEvent) => void) {
    let pending: AbortController | undefined;
    function cancel() {
        pending?.abort();
        pending = undefined;
    }
    const stale = "The page or field changed. Review the current form and try again.";
    async function run(raw: unknown): Promise<Result> {
        const parsed = requestSchema.safeParse(raw);
        const page = active();
        if (!parsed.success || !page || page.isDestroyed()) return { kind: "error", message: stale };
        const request = parsed.data;
        const url = page.getURL();
        const current = () => active() === page && !page.isDestroyed() && page.getURL() === url && !page.isLoadingMainFrame();
        let controller: AbortController | undefined;
        try {
            if (request.action === "job") {
                const text = await inspectPage(page, request);
                if (typeof text !== "string" || !current()) throw new AssistantError(stale);
                return { kind: "job", text };
            }
            const fields: Field[] = request.action === "analyze" ? [] : await inspectPage(page, { action: "scan" });
            if (!Array.isArray(fields) || !current()) throw new AssistantError(stale);
            if (request.action === "scan") return { kind: "fields", fields };
            const field = "id" in request ? fields.find(f => f.id === request.id) : undefined;
            if ("id" in request && (!field || localMapping(field) === "manual")) throw new AssistantError(stale);
            if (request.action === "fill") {
                if (!await inspectPage(page, request)) throw new AssistantError("Field changed or rejected the value. Fill it manually.");
                return { kind: "filled" };
            }
            if (pending) throw new AssistantError("Wait for the current request to finish.");
            pending = controller = new AbortController();
            const { signal } = controller;
            const apiKey = await key();
            if (!apiKey) throw new AssistantError("Save or unlock your OpenAI API key in Settings first.");
            if (!current() || signal.aborted) throw new AssistantError(stale);
            const client = { key: apiKey, signal, record };
            let result: Result;
            if (request.action === "match") {
                result = await matchFields(client, fields.filter(f => request.ids.includes(f.id)));
            } else {
                if (request.action === "draft" && (!field || field.kind === "select" || localMapping(field))) {
                    throw new AssistantError(stale);
                }
                const snapshot = profile();
                result = request.action === "option" ? await matchOption(client, snapshot, field!) :
                    await writeWithEvidence(client, snapshot, request.action,
                        request.action === "analyze" ? request.text : field!.label);
                if (profile().revision !== snapshot.revision) throw new AssistantError("Profile changed. Run the request again.");
            }
            if (!current() || signal.aborted) throw new AssistantError(stale);
            return result;
        } catch (error) {
            return { kind: "error", message: error instanceof AssistantError ? error.message :
                "Could not read the page or validate the response. Try again." };
        } finally {
            if (controller && pending === controller) pending = undefined;
        }
    }
    return { run, cancel };
}
