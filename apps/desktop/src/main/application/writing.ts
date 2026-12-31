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
    fieldPolicy,
    savedForField,
    authorize,
    applicationHistory,
    suggestField,
    fieldKey,
    type Application,
    type FieldDecision,
    type Field,
    type Mapping,
    type Posting,
} from "@get-hired/career-application";
import { redact, type Request, type Result } from "@get-hired/agent-assistant";
import {
    AssistantError,
    type DecisionCache,
    runAssistant,
    type MenuSample,
    type MenuDecision,
} from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import { inspectPage } from "../page.ts";
import type { formMemory } from "./memory.ts";
import { materials } from "./materials.ts";
import { pressMenuArrow } from "../frames.ts";

export function fieldTools(
    request: Request,
    {
        page,
        store,
        record,
        check,
        known,
        choices,
        decisions,
        classify,
        memory,
        posting,
        cache,
    }: {
        page: WebContents;
        store: ReturnType<typeof openCareerStore>;
        record: { jobId?: string | undefined; id: string } | undefined;
        check(): void;
        known: Map<string, Mapping>;
        choices: Map<string, { key: string; value: string; revision: number; details: string }>;
        decisions: Map<string, FieldDecision>;
        classify: (field: Field) => boolean;
        memory: ReturnType<typeof formMemory>;
        posting: Posting | undefined;
        cache: DecisionCache;
    },
    recover: (field: Field, value: string, sample: MenuSample) => Promise<MenuDecision | undefined>,
) {
    let optionKey: string | undefined;
    let greenhouse = false;
    let step: { step?: string; frame?: string } = {};
    let deferred = new Set<string>();
    const tools = {
        cache,
        mapping: (id: string) => known.get(id),
        inspectFields: async () => {
            let current = await inspectPage(page, { action: "scan" });
            greenhouse = current?.platform === "Greenhouse";
            step = current ?? {};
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
                    const displayed = await inspectPage(page, { action: "focusMenu", id: field.id });
                    check();
                    if (Array.isArray(displayed)) {
                        field.options = displayed.map((text) => ({ text, value: text }));
                    }
                }
            }
            if (current) {
                if (request.action === "option") {
                    const field = current.fields.find((f: Field) => f.id === request.id);
                    if (field) {
                        optionKey = fieldKey(field, current.step);
                    }
                }
                memory.observe(current.fields, current);
                for (const field of current.fields) {
                    if (request.action !== "match") {
                        field.decision = decisions.get(field.id);
                    }
                    memory.restore(field, current, record?.jobId ?? posting?.id);
                }
            }
            current?.fields.forEach((field: Field) => classify(field));
            return current;
        },
        readJob: () => inspectPage(page, { action: "job" }),
    };
    async function write(field: Field, value: string, attempted?: string[]) {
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
                field.kind === "textarea" ||
                !!field.meaning ||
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
        // One dispatch can yield several interactions before the site confirms it.
        attempted?.push(field.id);
        let result: unknown = await inspectPage(page, {
            action: "fill",
            id: field.id,
            value,
            capture,
            adaptive,
            prerequisite: field.prerequisite?.affirmative ? field.prerequisite.question : undefined,
        });
        // Each yielded control action is scoped to the original isolated frame.
        // Stop, tab switches, and profile changes must win over late results.
        while (
            result &&
            typeof result === "object" &&
            "interaction" in result &&
            typeof result.interaction === "string"
        ) {
            const token = result.interaction;
            let decision;
            try {
                check();
                if ("dateKey" in result) {
                    const keyCode = result.dateKey;
                    if (
                        typeof keyCode !== "string" ||
                        !/^(?:[0-9]|Tab)$/.test(keyCode) ||
                        field.section !== "work" ||
                        page.focusedFrame !== page.mainFrame
                    ) {
                        await inspectPage(page, { action: "resumeInteraction", token, cancel: true });
                        return false;
                    }
                    page.focus();
                    page.sendInputEvent({ type: "keyDown", keyCode });
                    if (keyCode !== "Tab") {
                        page.sendInputEvent({ type: "char", keyCode });
                    }
                    page.sendInputEvent({ type: "keyUp", keyCode });
                } else if (adaptive && "sample" in result && result.sample) {
                    decision = await recover(field, value, result.sample as MenuSample);
                    check();
                }
            } catch (error) {
                if (!page.isDestroyed()) {
                    await inspectPage(page, { action: "resumeInteraction", token, cancel: true }).catch(() => {});
                }
                throw error;
            }
            result = await inspectPage(page, { action: "resumeInteraction", token, decision });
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
    ): Promise<Extract<Result, { kind: "batch" | "error" }>> {
        const attempted: string[] = [];
        const verified: string[] = [];
        const missing: string[] = [];
        const profile = snapshot();
        if (job && record?.jobId && job.id !== record.jobId) {
            return { kind: "batch", attempted, verified, missing, untouched: values.map((value) => value.id) };
        }
        const report = job && materials(job, store, () => profile, check);
        const prepared = report?.kind === "report" ? report.materials : undefined;
        const history = prepared?.history ?? applicationHistory(profile);
        function localValue(field: Field, answer: string) {
            const details = store.readDetails();
            const item = suggestField(field, known.get(field.id), undefined, {}, [], prepared, details, history);
            if (field.section) {
                const section = field.section;
                return history
                    .filter((e) => e.kind === section)
                    .some(
                        (_, i) =>
                            suggestField(
                                field,
                                known.get(field.id),
                                undefined,
                                { [section + "-" + field.row]: i },
                                [],
                                prepared,
                                details,
                                history,
                            ).value === answer,
                    )
                    ? answer
                    : undefined;
            }
            return item.rule ? undefined : item.value;
        }
        let started = 0;
        try {
            for (const value of values) {
                check();
                started++;
                // Only a missing target before dispatch is safe to reconsider.
                // A refused or unconfirmed write may already have reached the site.
                async function inspectFields() {
                    const scan = await tools.inspectFields();
                    check();
                    if (scan && !scan.fields.some((field: Field) => field.id === value.id)) {
                        missing.push(value.id);
                    }
                    return scan;
                }
                if (value.profile) {
                    const live = (await inspectFields())?.fields.find((f: Field) => f.id === value.id);
                    check();
                    if (
                        !live ||
                        value.memory ||
                        (record?.jobId && job?.id !== record.jobId) ||
                        (live.decision?.context && live.decision.context.job !== job?.id)
                    ) {
                        continue;
                    }
                    const rule = profileSuggestion(live, store.readDetails(), job);
                    const permitted = authorize({
                        action: "rule",
                        field: live,
                        value: value.value,
                        expected: rule?.value,
                        reuse: !!store.permissions().reuse,
                        reserved: !!savedForField(live, store.answers(), job?.id, known.get(live.id), job),
                    });
                    if (permitted && (await write(live, permitted, attempted))) {
                        verified.push(value.id);
                    }
                    continue;
                }
                let answer = value.value;
                let observed: Field["options"] | undefined;
                if (value.resolveOption) {
                    const live: Field | undefined = (await inspectFields())?.fields.find(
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
                        localValue({ ...live, options: [], custom: true }, value.value) !== value.value ||
                        savedForField(live, store.answers(), job?.id, known.get(live.id), job)
                    ) {
                        continue;
                    }
                    const choice = await recover(live, value.value, {
                        labels: live.options.map((o) => o.text),
                        searchable: false,
                    });
                    check();
                    const option = choice?.action === "select_option" && live.options[choice.index];
                    if (!option) {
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
                        inspectFields,
                        fillField: async (field) => {
                            if (
                                observed &&
                                (!recoveryTopic(field) || JSON.stringify(field.options) !== JSON.stringify(observed))
                            ) {
                                return false;
                            }
                            const policy = fieldPolicy(field, known.get(field.id));
                            const context =
                                job ??
                                (record?.jobId && record.jobId !== posting?.id ? store.posting(record.jobId) : posting);
                            const answers = store.answers();
                            const saved = savedForField(field, answers, context?.id, policy.mapping, context);
                            const offered = choices.get(field.id);
                            choices.delete(field.id);
                            const current =
                                offered &&
                                offered.key === fieldKey(field, step.step) &&
                                offered.revision === store.revision() &&
                                offered.details === JSON.stringify(store.readDetails());
                            let resolved;
                            if (value.memory) {
                                if (!store.permissions().reuse) {
                                    return false;
                                }
                                resolved = authorize({
                                    action: "memory",
                                    field,
                                    rows: answers,
                                    job: context,
                                    mapping: policy.mapping,
                                    version: value.memory,
                                    via: "batch",
                                });
                            } else {
                                let expected = localValue(field, answer);
                                if (
                                    observed &&
                                    localValue({ ...field, options: [], custom: true }, value.value) === value.value
                                ) {
                                    expected = answer;
                                }
                                if (current) {
                                    expected = offered.value;
                                }
                                resolved = authorize({
                                    action: "local",
                                    field,
                                    mapping: policy.mapping,
                                    value: answer,
                                    expected,
                                    reserved: !!saved,
                                });
                            }
                            if (!resolved || resolved !== answer || !(await write(field, resolved, attempted))) {
                                return false;
                            }
                            if (saved && store.permissions().learn) {
                                const convert = typeof policy.mapping === "object" && policy.mapping.convert;
                                memory.reused(field, step, context?.id, {
                                    answerId: saved.id,
                                    version: memoryVersion(saved),
                                    ...(convert && { convert }),
                                });
                            }
                            return true;
                        },
                    },
                    snapshot,
                ).catch(() => undefined);
                if (result?.kind === "filled") {
                    verified.push(value.id);
                }
            }
        } catch (error) {
            if (!client.signal.aborted) {
                return {
                    kind: "error",
                    message:
                        error instanceof AssistantError
                            ? error.message
                            : "Could not finish autofill. Check the site before trying again.",
                    batch: { attempted, verified },
                };
            }
        }
        // Pause may interrupt a native write. Only release the tail that
        // never entered validation or dispatch, even if the site changed.
        return {
            kind: "batch",
            attempted,
            verified,
            missing,
            untouched: values.slice(started).map((value) => value.id),
        };
    }
    function offer(id: string, value: string) {
        if (!optionKey || !value) {
            return;
        }
        choices.set(id, {
            key: optionKey,
            value,
            revision: store.revision(),
            details: JSON.stringify(store.readDetails()),
        });
    }
    return { tools, write, fillBatch, offer };
}
