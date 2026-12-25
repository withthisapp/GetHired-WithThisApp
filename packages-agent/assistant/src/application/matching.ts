/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Matching
 */

import { applicationFields } from "@get-hired/career-profile";
import { questionKey, type ApplicationFact } from "@get-hired/career-profile/answers";
import {
    localMapping,
    comparisonKind,
    fieldPolicy,
    privacy,
    type FieldDecision,
    type Field,
    type Mapping,
} from "@get-hired/career-application";
import { startTask, type ModelClient } from "@get-hired/agent-runtime";
import { redact } from "../index.ts";
import type { Result } from "../index.ts";
import { questionIndex } from "./memory.ts";
import { matchForm, type Sources } from "./decisions.ts";
import { interpretMatch } from "./interpret.ts";

export type { Sources };

export type MatchResult = Extract<Result, { kind: "matches" }>;
export type DecisionCache = Map<string, { until: number; mapping: Mapping; decision: FieldDecision }>;

export async function matchFields(
    client: ModelClient,
    fields: Field[],
    saved: Pick<ApplicationFact, "id" | "question" | "meaning">[] = [],
    cache?: DecisionCache,
    available?: Sources,
): Promise<MatchResult> {
    const matches: Record<string, Mapping> = {};
    const decisions: Record<string, FieldDecision> = {};
    const safe = saved.filter((a) => !privacy({ label: a.question }) && a.meaning.context === "general");
    // Search the full eligible memory locally before limiting labels sent to Sol.
    // This order never authorizes reuse. The same independent checks still apply.
    const rank = questionIndex(safe);
    const eligible = fields.filter((f) => !f.section && !localMapping(f) && fieldPolicy(f).allowMatch);
    const ranked = eligible
        .flatMap((f) =>
            rank(f.label)
                .slice(0, 20)
                .map((item, position) => ({ item, position })),
        )
        .sort((a, b) => a.position - b.position);
    const questions = [...new Set([...ranked.map((r) => r.item), ...safe])].slice(0, 20);
    const pending: { field: Field; key: string; ids: string[] }[] = [];
    const groups = new Map<string, string[]>();
    for (const f of fields) {
        if (!fieldPolicy(f).allowMatch) {
            continue;
        }
        const exact =
            !f.section &&
            !localMapping(f) &&
            safe.find(
                (q) =>
                    questionKey(q.question) === questionKey(f.label) && comparisonKind(f, q.question) === "equivalent",
            );
        if (exact) {
            matches[f.id] = { answerId: exact.id };
            continue;
        }
        // No values, page IDs, or generated text. A fresh DOM ID is required even on a hit.
        const key = JSON.stringify([
            f.kind,
            f.section,
            f.label,
            f.group,
            f.help,
            f.required,
            f.autocomplete,
            f.limit,
            f.options.map((o) => o.text),
            available,
            f.section ? [] : questions,
        ]);
        const hit = cache?.get(key);
        if (hit && hit.until > Date.now()) {
            matches[f.id] = hit.mapping;
            decisions[f.id] = { ...hit.decision, cached: true };
            continue;
        }
        // Group before splitting into batches. Only the classification is
        // shared. Each live field still resolves its own row and answer.
        const group = groups.get(key);
        if (group) {
            group.push(f.id);
            continue;
        }
        const ids = [f.id];
        pending.push({ field: f, key, ids });
        // A saved-answer comparison needs independent review for each field.
        if (f.section || localMapping(f) || !questions.some((q) => comparisonKind(f, q.question))) {
            groups.set(key, ids);
        }
    }
    // Interpretation and matching share a single request for each group.
    for (let i = 0; i < pending.length; i += 8) {
        const batch = pending.slice(i, i + 8);
        const result = await classify(client, batch, questions, available);
        for (const { field, key, ids } of batch) {
            const mapping = result.matches[field.id] ?? "manual";
            const decision = result.decisions?.[field.id];
            for (const id of ids) {
                matches[id] = mapping;
                if (decision) {
                    decisions[id] = { ...decision };
                }
            }
            if (
                !cache ||
                !decision ||
                decision.confidence < 0.9 ||
                typeof mapping !== "string" ||
                mapping === "ask" ||
                mapping === "manual"
            ) {
                continue;
            }
            if (cache.size >= 256) {
                cache.delete(cache.keys().next().value!);
            }
            cache.set(key, { mapping, decision, until: Date.now() + 15 * 60_000 });
        }
    }
    return { kind: "matches", matches, ...(Object.keys(decisions).length ? { decisions } : {}) };
}

async function classify(
    client: ModelClient,
    pending: { field: Field; ids: string[] }[],
    questions: Pick<ApplicationFact, "id" | "question" | "meaning">[],
    available?: Sources,
): Promise<MatchResult> {
    const plans = await matchForm(
        startTask(client, "match"),
        pending.map((p) => p.field),
        {
            availableDetails: Object.keys(applicationFields),
            available,
            // A literal subject repeats the original unredacted form label.
            facts: questions.map((q, index) => ({
                index,
                question: redact(q.question),
                meaning: q.meaning.purpose === "literal" ? undefined : q.meaning,
            })),
        },
    );
    const result: MatchResult = { kind: "matches", matches: {}, decisions: {} };
    pending.forEach(({ field }, index) => {
        const proposals = plans.filter((p) => p.field === index);
        if (proposals.length !== 1) {
            result.matches[field.id] = "ask";
            return;
        }
        const { mapping, decision } = interpretMatch(field, proposals[0]!, questions);
        result.matches[field.id] = mapping;
        result.decisions![field.id] = decision;
    });
    return result;
}
