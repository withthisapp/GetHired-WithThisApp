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
    recoveryTopic,
    deferredLocationFields,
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
import {
    type DecisionCache,
    runAssistant,
    type MenuSample,
    type MenuDecision,
} from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";
import { pressMenuArrow } from "../frames.ts";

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
    recover: (field: Field, value: string, sample: MenuSample) => Promise<MenuDecision | undefined>,
) {
    let greenhouse = false;
    let deferred = new Set<string>();
    const tools = {
        cache,
        mapping: (id: string) => known.get(id),
        inspectFields: async () => {
            let current = await inspectPage(page, { action: "scan" });
            greenhouse = current?.platform === "Greenhouse";
            if (request.action === "batch" && current) {
                deferred = deferredLocationFields(
                    current.fields.filter(
                        (f: Field) => f.required || f.unverified || request.values.some((item) => item.id === f.id),
                    ),
                );
            }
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
        check();
        if (request.action === "batch" && (field.appendable || deferred.has(field.id))) {
            return false;
        }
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
        if (field.custom && greenhouse && !field.options.length) {
            const target = await inspectPage(page, { action: "focusMenu", id: field.id });
            check();
            if (typeof target === "string") {
                if (!(await pressMenuArrow(page, target))) {
                    return false;
                }
                await new Promise((resolve) => setTimeout(resolve, 180));
            }
        }
        check();
        const adaptive =
            request.action === "batch" &&
            !!request.adaptive &&
            !!field.custom &&
            !!recoveryTopic(field) &&
            !request.values.some(
                (entry) => entry.id === field.id && (entry.profile || entry.memory || entry.resolveOption),
            );
        let result: unknown = await inspectPage(page, { action: "fill", id: field.id, value, capture, adaptive });
        // Each yielded menu action is scoped to the original isolated frame.
        // Stop, tab switches, and profile changes must win over late results.
        while (result && typeof result === "object" && "menu" in result && typeof result.menu === "string") {
            const token = result.menu;
            let decision;
            try {
                check();
                if (adaptive && "sample" in result && result.sample) {
                    decision = await recover(field, value, result.sample as MenuSample);
                    check();
                }
            } catch (error) {
                if (!page.isDestroyed()) {
                    await inspectPage(page, { action: "resumeMenu", token, cancel: true }).catch(() => {});
                }
                throw error;
            }
            result = await inspectPage(page, { action: "resumeMenu", token, decision });
        }
        check();
        const ok = result === true;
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
            let answer = value.value;
            let observed: Field["options"] | undefined;
            if (value.resolveOption) {
                const live: Field | undefined = (await tools.inspectFields())?.fields.find(
                    (f: Field) => f.id === value.id,
                );
                check();
                if (
                    request.action !== "batch" ||
                    !request.adaptive ||
                    !live ||
                    live.control !== "dropdown" ||
                    value.memory ||
                    !recoveryTopic(live) ||
                    savedForField(live, store.answers(), job?.id, known.get(live.id), job)
                ) {
                    failed ??= value.id;
                    continue;
                }
                const choice = await recover(live, value.value, {
                    labels: live.options.map((o) => o.text),
                    searchable: false,
                });
                check();
                const option = choice?.action === "select_option" && live.options[choice.index];
                if (!option) {
                    failed ??= value.id;
                    continue;
                }
                observed = live.options;
                answer = option.text;
            }
            const fill = { action: "fill" as const, id: value.id, value: answer };
            const result = await runAssistant(
                client,
                fill,
                {
                    ...tools,
                    fillField: async (field) => {
                        if (
                            observed &&
                            (!recoveryTopic(field) || JSON.stringify(field.options) !== JSON.stringify(observed))
                        ) {
                            return false;
                        }
                        const policy = fieldPolicy(field, known.get(field.id));
                        const saved = savedForField(field, store.answers(), job?.id, policy.mapping, job);
                        if (value.memory !== (saved && memoryVersion(saved))) {
                            return false;
                        }
                        return (
                            policy.canBatch(answer, saved, undefined, store.preferences().reuse) && write(field, answer)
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
