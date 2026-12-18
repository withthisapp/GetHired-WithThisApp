/**
 * @author GetHired Contributers
 * @package Agent Assistant
 * @namespace Root
 * @description Service
 */

import type { z } from "zod";
import type { CareerProfile, Details } from "@get-hired/career-profile";
import type { SavedAnswer } from "@get-hired/career-profile/answers";
import { fieldPolicy, optionCategory, type Application, type AddRow, type Field, type HistoryKind, type Mapping } from "@get-hired/career-application";
import { AssistantError, startPageTask, type ModelClient } from "@get-hired/agent-runtime";
import { redact, type Result } from "./index.ts";
import { writeWithEvidence } from "./resume.ts";
import { matchFields, type DecisionCache, type Sources } from "./application/matching.ts";
import { classifyContext } from "./application/context.ts";
import { matchCategory, matchOption } from "./application/options.ts";
import type { requestSchema } from "./application/requests.ts";

export { AssistantError, writeWithEvidence, matchFields, matchOption, type DecisionCache };
export { suggestFit } from "./resume.ts";
export { applicationRequest, requestSchema } from "./application/requests.ts";
export { flowInput, planApplication } from "./application/flow.ts";

interface PageTools {
    job?: Application;
    inspectFields(): Promise<{ fields: Field[]; add: AddRow[] } | null>;
    readJob(): Promise<string | null>;
    answerContext?: string;
    recordDraft?: (question: string, text: string) => void;
    answer?: (label: string, maxCharacters: number) => Promise<Result>;
    fillField?: (field: Field) => Promise<boolean>;
    cache?: DecisionCache;
    mapping?: (id: string) => Mapping | undefined;
    preferences?: () => Details | undefined;
    availableSources?: () => Sources;
    savedQuestions?: () => Pick<SavedAnswer, "id" | "question">[];
}

// Each click gets one local capability. The next click needs the same
// button and exactly one new row. No page write is exposed to the model.
export async function addRows(client: ModelClient, page: Pick<PageTools, "inspectFields">,
    request: { id: string; section: HistoryKind; count: number }, available: number, click: () => Promise<boolean>) {
    let count = 0;
    let previous: number | undefined;
    while (count < request.count) {
        const task = startPageTask(client, "add");
        const current = await task.local("inspect_fields", page.inspectFields);
        const button = current?.add.find(b => b.id === request.id && b.section === request.section);
        if (!button || button.count >= available || (previous !== undefined && previous !== button.count)) break;
        if (!await task.local("add_row", click)) break;
        let after: AddRow | undefined;
        for (let i = 0; i < 12; i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
            const scan = await startPageTask(client, "scan").local("inspect_fields", page.inspectFields);
            after = scan?.add.find(b => b.id === request.id && b.section === request.section);
            if (!after || after.count !== button.count) break;
        }
        if (!after || after.count !== button.count + 1) break;
        previous = after.count;
        count++;
    }
    return count;
}

export const stale = "The page or field changed. Review the current form and try again.";

// Page tools stay here. The resume agent only receives reviewed job text or
// the label of a freshly inspected question, plus a read-only profile snapshot.
export async function runAssistant(client: ModelClient, request: z.infer<typeof requestSchema>,
    page: PageTools, profile: () => CareerProfile): Promise<Result> {
    if (request.action === "analyze") return writeWithEvidence(client, profile(), "analyze", request.text);
    if (request.action === "job") {
        const text = await startPageTask(client, "job").local("read_job", page.readJob);
        if (typeof text !== "string") throw new AssistantError(stale);
        return { kind: "job", text };
    }
    const task = startPageTask(client, request.action === "fill" ? "fill" : "scan");
    const scan = await task.local("inspect_fields", page.inspectFields);
    if (!scan || !Array.isArray(scan.fields)) throw new AssistantError(stale);
    if (request.action === "scan") return { kind: "fields", ...scan };
    const { fields } = scan;
    if (request.action === "match") {
        const target = fields.filter(f => request.ids.includes(f.id));
        const result = await matchFields(client, target, page.savedQuestions?.(), page.cache, page.availableSources?.());
        if (page.job && page.job.id === request.jobId) await classifyContext(client, target, page.job, result, page.preferences?.());
        return result;
    }

    const field = fields.find(f => f.id === request.id);
    if (!field) throw new AssistantError(stale);
    const policy = fieldPolicy(field, page.mapping?.(field.id));
    if (request.action === "fill") {
        if (!page.fillField || !policy.canFill(request.value, request.confirmed)) throw new AssistantError(stale);
        const filled = await task.local("fill_field", () => page.fillField!(field));
        if (!filled) throw new AssistantError("Field changed or rejected the value. Fill it manually.");
        return { kind: "filled" };
    }
    if (request.action === "option") {
        const category = optionCategory(field, policy.mapping);
        if (!category) return matchOption(client, profile(), field);
        return matchCategory(client, field, category);
    }
    if (!policy.allowDraft) throw new AssistantError(stale);
    const maxCharacters = Math.min(field.limit ?? 5000, 5000);
    const result = page.answer ? await page.answer(field.label, maxCharacters) :
        await writeWithEvidence(client, profile(), "draft", JSON.stringify({ question: redact(field.label), maxCharacters, context: page.answerContext }));
    if (result.kind === "answer") page.recordDraft?.(field.label, result.text);
    return result;
}
