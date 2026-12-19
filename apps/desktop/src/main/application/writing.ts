/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Writing
 */

import type { WebContents } from "electron";
import type { CareerProfile } from "@get-hired/career-profile";
import { memoryVersion } from "@get-hired/career-profile/answers";
import {
    localMapping,
    profileSuggestion,
    privacy,
    jobQuestion,
    fieldPolicy,
    savedForField,
    type Application,
    type FieldDecision,
    type Field,
    type Mapping,
} from "@get-hired/career-application";
import { redact, type Request } from "@get-hired/agent-assistant";
import { type DecisionCache, runAssistant } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";

export function fieldTools(
    request: Request,
    {
        page,
        store,
        record,
        check,
        known,
        decisions,
        cache,
    }: {
        page: WebContents;
        store: ReturnType<typeof openCareerStore>;
        record: { jobId?: string | undefined; id: string } | undefined;
        check(): void;
        known: Map<string, Mapping>;
        decisions: Map<string, FieldDecision>;
        cache: DecisionCache;
    },
) {
    const host = new URL(page.getURL()).hostname;
    const tools = {
        cache,
        mapping: (id: string) => known.get(id),
        inspectFields: async () => {
            let current = await inspectPage(page, { action: "scan" });
            if (request.action === "option" && current?.platform === "Workday") {
                const source = current.fields.find((f: Field) => f.id === request.id);
                if (source?.custom && !source.options.length && localMapping(source) === "source") {
                    check();
                    if (!(await inspectPage(page, { action: "focusMenu", id: source.id }))) {
                        return null;
                    }
                    check();
                    current = await inspectPage(page, { action: "scan" });
                }
            }
            if (request.action === "match" && current?.platform === "Workday") {
                for (const field of current.fields as Field[]) {
                    if (
                        !field.questionnaire ||
                        !field.custom ||
                        !request.ids.includes(field.id) ||
                        privacy(field) === "manual"
                    ) {
                        continue;
                    }
                    check();
                    const choices = await inspectPage(page, { action: "focusMenu", id: field.id });
                    check();
                    if (Array.isArray(choices)) {
                        field.options = choices.map((text) => ({ text, value: text }));
                    }
                }
            }
            if (request.action !== "match" && current) {
                for (const field of current.fields) {
                    field.decision = decisions.get(field.id);
                }
            }
            return current;
        },
        readJob: () => inspectPage(page, { action: "job" }),
    };
    async function write(field: Field, value: string) {
        const policy = fieldPolicy(field, known.get(field.id));
        const eligible =
            record &&
            !field.section &&
            !policy.contact &&
            !policy.manual &&
            !privacy(field) &&
            !policy.skill &&
            (policy.mapping === "question" ||
                policy.mapping === "preference" ||
                policy.mapping === "fact" ||
                policy.mapping === "temporaryPreference" ||
                policy.mapping === "jobPreference" ||
                policy.mapping === "companyPreference" ||
                field.kind === "textarea" ||
                jobQuestion(field.label) ||
                !!savedForField(field, store.answers(), record.jobId, policy.mapping));
        const capture = eligible ? { record: record.id, question: redact(field.label) } : undefined;
        // Greenhouse's React menus ignore synthetic keyboard events.
        // Only open a verified live, empty menu, then re-scan before choosing.
        if (
            field.custom &&
            host.endsWith(".greenhouse.io") &&
            !field.options.length &&
            (await inspectPage(page, { action: "focusMenu", id: field.id }))
        ) {
            check();
            page.focus();
            page.sendInputEvent({ type: "keyDown", keyCode: "Down" });
            page.sendInputEvent({ type: "keyUp", keyCode: "Down" });
            await new Promise((resolve) => setTimeout(resolve, 180));
            check();
        }
        const ok = await inspectPage(page, { action: "fill", id: field.id, value, capture });
        if (ok && capture) {
            store.tracker.answer(capture.record, { question: capture.question, answer: redact(value) });
        }
        return ok;
    }

    async function fillBatch(
        values: Extract<Request, { action: "batch" }>["values"],
        job: Application | undefined,
        client: Parameters<typeof runAssistant>[0],
        snapshot: () => CareerProfile,
    ) {
        let count = 0;
        let failed;
        for (const value of values) {
            check();
            if (value.profile) {
                const live = (await tools.inspectFields())?.fields.find((f: Field) => f.id === value.id);
                check();
                if (
                    !live ||
                    !store.preferences().reuse ||
                    value.memory ||
                    (record?.jobId && job?.id !== record.jobId) ||
                    (live.decision?.context && live.decision.context.job !== job?.id) ||
                    savedForField(live, store.answers(), job?.id, known.get(live.id), job)
                ) {
                    failed ??= value.id;
                    continue;
                }
                const rule = profileSuggestion(live, store.readDetails(), job);
                if (rule?.value && rule.value === value.value && (await write(live, rule.value))) {
                    count++;
                } else {
                    failed ??= value.id;
                }
                continue;
            }
            const fill = { action: "fill" as const, id: value.id, value: value.value };
            const result = await runAssistant(
                client,
                fill,
                {
                    ...tools,
                    fillField: async (field) => {
                        const policy = fieldPolicy(field, known.get(field.id));
                        const saved = savedForField(field, store.answers(), job?.id, policy.mapping, job);
                        if (value.memory !== (saved && memoryVersion(saved))) {
                            return false;
                        }
                        return (
                            policy.canBatch(value.value, saved, undefined, store.preferences().reuse) &&
                            write(field, value.value)
                        );
                    },
                },
                snapshot,
            ).catch(() => undefined);
            if (result?.kind === "filled") {
                count++;
            } else {
                failed ??= value.id;
            }
        }
        return { count, failed };
    }
    return { tools, write, fillBatch };
}
