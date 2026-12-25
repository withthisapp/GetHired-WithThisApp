/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Root
 * @description Service
 */

import type { z } from "zod";
import type { CareerProfile, Details } from "@get-hired/career-profile";
import type { ApplicationFact } from "@get-hired/career-profile/answers";
import {
    fieldPolicy,
    authorize,
    optionCategory,
    privacy,
    type Application,
    type AddRow,
    type Field,
    type HistoryKind,
    type Mapping,
} from "@get-hired/career-application";
import { AssistantError, startPageTask, type ModelClient } from "@get-hired/agent-runtime";
import { redact, type Result } from "./index.ts";
import { createResearch, draftAnswer } from "./evidence.ts";
export { identifyDocuments, writeDocument, type DocumentRenderer } from "./documents.ts";
import { matchFields, type DecisionCache, type Sources } from "./application/matching.ts";
import { classifyContext, questionnaire } from "./application/context.ts";
import { matchCategory, matchOption } from "./application/options.ts";
import type { requestSchema } from "./application/requests.ts";

export { AssistantError, draftAnswer, matchFields, matchOption, type DecisionCache };
export { researchSessions } from "./evidence.ts";
export { solveForm } from "./application/solve.ts";
export { suggestFit } from "./resume.ts";
export { applicationRequest, requestSchema } from "./application/requests.ts";
export { fillPlan, flowInput, planApplication } from "./application/flow.ts";
export { menuRecovery, type MenuDecision, type MenuSample } from "./application/recovery.ts";

interface PageTools {
    job?: Application | undefined;
    inspectFields(): Promise<Pick<
        Extract<Result, { kind: "fields" }>,
        "fields" | "add" | "step" | "platform" | "frame"
    > | null>;
    readJob(): Promise<string | null>;
    answerContext?: string;
    recordDraft?: ((question: string, text: string) => void) | undefined;
    answer?: ((label: string, maxCharacters: number) => Promise<Result>) | undefined;
    fillField?: ((field: Field) => Promise<boolean>) | undefined;
    cache?: DecisionCache;
    mapping?: (id: string) => Mapping | undefined;
    preferences?: () => Details | undefined;
    availableSources?: () => Sources;
    savedQuestions?: () => Pick<ApplicationFact, "id" | "question" | "meaning">[];
}

// Each click uses a freshly verified identity. Workday replaces Add with
// Add Another, so only accept a replacement on the same unambiguous step.
export async function addRows(
    client: ModelClient,
    page: Pick<PageTools, "inspectFields">,
    request: { id: string; section: HistoryKind; count: number },
    available: number,
    click: (id: string) => Promise<boolean>,
) {
    let count = 0;
    let previous: number | undefined;
    let id = request.id;
    while (count < request.count) {
        const task = startPageTask(client, "add");
        const current = await task.local("inspect_fields", page.inspectFields);
        const button = current?.add.find((b) => b.id === id && b.section === request.section);
        if (!button || !authorize({ action: "add", current: button.count, available, expected: previous })) {
            break;
        }
        const workday = current?.platform === "Workday" && current.step && !current.frame;
        if (workday && current.add.filter((b) => b.section === request.section).length !== 1) {
            break;
        }
        if (!(await task.local("add_row", () => click(id)))) {
            break;
        }
        let after: AddRow | undefined;
        for (let i = 0; i < (workday ? 24 : 12); i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            const scan = await startPageTask(client, "scan").local("inspect_fields", page.inspectFields);
            if (workday) {
                if (scan?.platform !== "Workday" || scan.frame || scan.step !== current.step) {
                    break;
                }
                const matches = scan.add.filter((b) => b.section === request.section);
                if (matches.length > 1) {
                    break;
                }
                // Add is temporarily disabled while the site creates the row.
                if (!matches.length) {
                    continue;
                }
                after = matches[0];
            } else {
                after = scan?.add.find((b) => b.id === id && b.section === request.section);
            }
            if (!after || after.count !== button.count) {
                break;
            }
        }
        if (!after || after.count !== button.count + 1) {
            break;
        }
        id = after.id;
        previous = after.count;
        count++;
    }
    return count;
}

export const stale = "The page or field changed. Review the current form and try again.";

// Page tools stay here. The resume agent only receives reviewed job text or
// the label of a freshly inspected question, plus a read-only profile snapshot.
export async function runAssistant(
    client: ModelClient,
    request: Exclude<z.infer<typeof requestSchema>, { action: "analyze" }>,
    page: PageTools,
    profile: () => CareerProfile,
): Promise<Result> {
    if (request.action === "job") {
        const text = await startPageTask(client, "job").local("read_job", page.readJob);
        if (typeof text !== "string") {
            throw new AssistantError(stale);
        }
        return { kind: "job", text };
    }
    const task = startPageTask(client, request.action === "fill" ? "fill" : "scan");
    const scan = await task.local("inspect_fields", page.inspectFields);
    if (!scan || !Array.isArray(scan.fields)) {
        throw new AssistantError(stale);
    }
    if (request.action === "scan") {
        return { kind: "fields", ...scan };
    }
    const { fields } = scan;
    if (request.action === "match") {
        const target = fields.filter((f) => request.ids.includes(f.id));
        const job = page.job?.id === request.jobId ? page.job : undefined;
        const scoped: Extract<Result, { kind: "matches" }> = { kind: "matches", matches: {}, decisions: {} };
        const prompts = target.filter((f) => f.questionnaire && privacy(f) !== "manual");
        if (job && prompts.length) {
            await questionnaire(client, prompts, job, scoped);
        }
        // Workday also hosts ordinary authorization, salary, and narrative
        // questions. Keep their existing policies if no targeted rule applies.
        const ordinary = target
            .filter((f) => !scoped.decisions?.[f.id])
            .map((f) => (f.questionnaire ? { ...f, questionnaire: false } : f));
        const result = await matchFields(
            client,
            ordinary,
            page.savedQuestions?.(),
            page.cache,
            page.availableSources?.(),
        );
        if (job) {
            await classifyContext(client, ordinary, job, result, page.preferences?.());
        }
        if (prompts.length) {
            Object.assign(result.matches, scoped.matches);
            result.decisions ??= {};
            for (const field of prompts) {
                result.decisions[field.id] = scoped.decisions?.[field.id] ?? {
                    ...(result.decisions[field.id] ?? { confidence: 0 }),
                    ordinary: true,
                };
            }
        }
        const missing = request.ids.filter((id) => !target.some((field) => field.id === id));
        return missing.length ? { ...result, missing } : result;
    }

    const field = fields.find((f) => f.id === request.id);
    if (!field) {
        throw new AssistantError(stale);
    }
    const policy = fieldPolicy(field, page.mapping?.(field.id));
    if (request.action === "fill") {
        if (
            !page.fillField ||
            !authorize({
                action: "user",
                field,
                mapping: policy.mapping,
                value: request.value,
                confirmed: request.confirmed,
            })
        ) {
            throw new AssistantError(stale);
        }
        const filled = await task.local("fill_field", () => page.fillField!(field));
        if (!filled) {
            throw new AssistantError("Field changed or rejected the value. Fill it manually.");
        }
        return { kind: "filled" };
    }
    if (request.action === "option") {
        const category = optionCategory(field, policy.mapping);
        if (!category) {
            return matchOption(client, profile(), field);
        }
        return matchCategory(client, field, category, request.preferred);
    }
    if (!policy.allowDraft) {
        throw new AssistantError(stale);
    }
    const maxCharacters = Math.min(field.limit ?? 5000, 5000);
    const question = field.help && field.kind === "textarea" ? [field.label, field.help].join("\n") : field.label;
    const result = page.answer
        ? await page.answer(question, maxCharacters)
        : await draftAnswer(
              client,
              createResearch(profile(), "").open(question),
              JSON.stringify({ question: redact(question), maxCharacters, context: page.answerContext }),
          );
    if (result.kind === "answer") {
        page.recordDraft?.(field.label, result.text);
    }
    return result;
}
