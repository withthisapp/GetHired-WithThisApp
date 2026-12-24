/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Answers
 */

import type { Request, Result } from "@get-hired/agent-assistant";
import { categories, optionCategory, type suggestField } from "@get-hired/career-application";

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

export async function fillChoice(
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
        } else if (result.kind === "error") {
            warn(result.message);
        }
        return { field, failed: result.kind === "error" };
    }
    return undefined;
}

export async function fillSkill(prepared: Suggestion[], { request, write, warn }: AnswerActions) {
    const question = prepared.find(({ policy, value, saved }) => policy.skill && !saved && !value);
    if (!question) {
        return;
    }
    const { field, policy } = question;
    const result = await request({ action: "option", id: field.id }, "Choosing a skill…");
    if (result.kind === "option" && policy.canBatch(result.value)) {
        await write([{ id: field.id, value: result.value }]);
    } else if (result.kind === "error") {
        warn(result.message);
    }
    return { field, failed: result.kind === "error" };
}
