/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Answers
 */

import type { Request, Result } from "@get-hired/agent-assistant";
import { categories, optionCategory, type suggestField } from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";

type Suggestion = ReturnType<typeof suggestField>;
export type AutofillRequest = (input: Request, status: string) => Promise<Result>;
interface AnswerActions {
    request: AutofillRequest;
    write(values: Extract<Request, { action: "batch" }>["values"]): Promise<void>;
    warn(message: string): void;
}

export function dynamicSource({ field, policy, raw }: Suggestion, platform: string | undefined) {
    return (
        platform === "Workday" &&
        field.custom &&
        !field.options.length &&
        policy.contact === "source" &&
        categories.source.some((name) => name.toLowerCase() === raw.toLowerCase())
    );
}

export async function fillChoices(
    items: Suggestion[],
    platform: string | undefined,
    { request, write, warn }: AnswerActions,
) {
    for (const item of items) {
        const { field, raw, policy, saved } = item;
        if (saved) {
            continue;
        }
        const dynamic = dynamicSource(item, platform);
        const category = dynamic ? "source" : optionCategory(field, policy.mapping);
        if (!category) {
            continue;
        }
        const key = categories[category].find((v) => v.toLowerCase() === raw.toLowerCase());
        if (!key) {
            continue;
        }
        const result = await request({ action: "option", id: field.id, preferred: key }, "Checking menu choices…");
        const value = result.kind === "categories" ? result.choices[key] : "";
        if (
            value &&
            policy.canBatch(value) &&
            (dynamic || field.options.filter((o) => o.text === value).length === 1)
        ) {
            await write([{ id: field.id, value }]);
        } else if (dynamic) {
            warn("Check the application source on the site.");
        }
    }
}

export async function answerQuestions(
    prepared: Suggestion[],
    additional: Details["additional"],
    jobId: string | undefined,
    { request, write, warn }: AnswerActions,
) {
    const questions = prepared.filter(
        ({ field, policy, value, saved }) =>
            !field.section &&
            !saved &&
            !value &&
            (/^additional information$/i.test(field.label)
                ? !!additional && jobId !== undefined && policy.allowDraft
                : policy.skill || (policy.mapping === "question" && policy.allowDraft)),
    );
    let drafted = false;
    for (const [i, { field, policy }] of questions.entries()) {
        const step = i + 1 + " of " + questions.length + "…";
        const result = await request(
            policy.skill ? { action: "option", id: field.id } : { action: "draft", id: field.id, jobId },
            (policy.skill ? "Choosing option " : "Sol is answering ") + step,
        );
        if (result.kind === "error") {
            warn(result.message);
            continue;
        }

        let value = "";
        if (result.kind === "answer") {
            drafted = true;
            value = result.text;
        } else if (result.kind === "option") {
            value = result.value;
        }
        if (!policy.canBatch(value)) {
            warn("An answer did not fit. Review the remaining fields.");
            continue;
        }
        await write([{ id: field.id, value }]);
    }

    return drafted;
}
