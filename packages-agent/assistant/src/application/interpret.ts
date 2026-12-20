/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Interpret
 */

import type { LunaDecision } from "@get-hired/agent-settings";
import { applicationFields } from "@get-hired/career-profile";
import { lifetimes } from "@get-hired/career-profile/answers";
import { columns, type Field, type FieldDecision, type Mapping } from "@get-hired/career-application";
import type { decideFields } from "./decisions.ts";

export const thresholds = {
    classification: 0.9,
    source: 0.9,
    equivalent: 0.9,
    suggest: 0.6,
    scope: 0.8,
    lifetime: 0.7,
};

type Batch = Awaited<ReturnType<typeof decideFields>>;
function memoryPolicy(meta: FieldDecision, inspect: Batch["inspect"], i: number) {
    const scope = inspect("scope" + i, thresholds.scope);
    const ttl = inspect("ttl" + i, thresholds.lifetime);
    if (scope.choice === "dependent" || (scope.choice === "job" && (scope.confidence ?? 0) >= 0.6)) {
        scope.reason = "accepted";
    }
    if (scope.reason === "accepted") {
        meta.scope = (["dependent", "job", "company", "shared"] as const).find((s) => s === scope.choice);
    }
    if (ttl.reason === "accepted") {
        meta.lifetime = lifetimes.find((v) => v === ttl.choice);
    }
}

function compareAnswers(batch: Batch, i: number, ids: string[]) {
    return (batch.comparisons[i] ?? []).map(({ index, kind, name }) => {
        // A separate response owns these slots. No comparison can supply a
        // missing field classification, source or memory policy.
        const check = batch.inspectReuse!(name, thresholds.suggest, ids);
        const equivalent = kind === "convertible" || check.choice === kind;
        const positive = check.reason === "accepted" && equivalent;
        if (check.reason === "accepted") {
            // Only an unambiguous, independently approved pair can be credited.
            check.reason = positive ? "reuse_declined" : "different";
        }
        return { index, kind, check, positive };
    });
}

function routeField(route: FieldDecision["source"], choice: string, kind: Field["kind"]): Mapping {
    if (route === "sol_generation" && choice === "question" && kind !== "select") {
        return "question";
    }
    if (route === "deterministic_calculation" && choice === "yearsExperience") {
        return "yearsExperience";
    }
    if (route === "verified_experience" && (choice === "currentCompany" || choice === "currentJobTitle")) {
        return choice;
    }
    if (
        (!route || (route === "profile_detail" && Object.hasOwn(applicationFields, choice))) &&
        !(kind === "select" && choice === "question")
    ) {
        return choice as Mapping;
    }
    return "ask";
}

// A proposed reuse still needs independent review before it becomes a mapping.
export function interpretFields(pending: { field: Field; ids: string[] }[], batch: Batch) {
    const { input, alternatives, options, inspect } = batch;
    const matches: Record<string, Mapping> = {};
    const decisions: Record<string, FieldDecision> = {};
    const reviews = new Map<string, LunaDecision>();
    const candidates = input.flatMap((row, i) => {
        const {
            field: { id },
            ids,
        } = pending[i]!;
        matches[id] = "manual";
        const classification = inspect(row.field, thresholds.classification, ids);
        const source = row.section ? undefined : inspect("source" + i, thresholds.source, ids);
        const pairs = compareAnswers(batch, i, ids);
        const { choice, confidence } = classification;
        if (!choice || confidence === undefined) {
            return [];
        }
        const meta: FieldDecision = { confidence };
        decisions[id] = meta;
        if (source?.reason === "accepted") {
            meta.source = options[i]?.find((o) => o.value === source.choice)?.value;
            meta.sourceConfidence = source.confidence;
        }
        if (meta.source === "manual_only" || (choice === "manual" && classification.reason === "accepted")) {
            classification.reason = "manual";
            return [];
        }
        matches[id] = "ask";
        if (row.section) {
            meta.column = columns.find((c) => c === choice && classification.reason === "accepted");
            if (meta.column) {
                matches[id] = "fact";
            } else if (classification.reason === "accepted") {
                classification.reason = "needs_review";
            }
            return [];
        }

        memoryPolicy(meta, inspect, i);
        // Older responses can omit the optional route. An explicit rejection
        // must never fall back to the unrestricted, category-only path.
        if (source && source.reason !== "missing" && source.reason !== "accepted") {
            if (classification.reason === "accepted") {
                classification.reason = "source_rejected";
            }
            return [];
        }
        if (meta.scope === "dependent") {
            classification.reason = "dependent";
            return [];
        }
        const compatible =
            (!meta.scope || meta.scope === "shared") &&
            (confidence < thresholds.classification ||
                ["fact", "preference", "temporaryPreference", "ask"].includes(choice));
        const relation = pairs.length === 1 && pairs[0]?.check.choice;
        if (relation === "context_dependent" || relation === "different" || relation === "insufficient_evidence") {
            meta.relation = relation;
        }
        const positive = pairs.filter((pair) => pair.positive);
        if (compatible && positive.length > 1) {
            meta.relation = "insufficient_evidence";
            classification.reason = "ambiguous";
            return [];
        }
        if (compatible && positive.length === 1 && positive[0]) {
            const { index, check, kind } = positive[0];
            meta.relation = kind;
            meta.reuse = check.confidence!;
            reviews.set(row.field, check);
            if (classification.reason === "accepted") {
                classification.reason = "needs_review";
            }
            return [
                {
                    ...row,
                    index,
                    relation: kind,
                    savedQuestion: alternatives[index]!.label,
                    confirm: meta.reuse < thresholds.equivalent,
                },
            ];
        }
        if (classification.reason === "accepted") {
            matches[id] = routeField(meta.source, choice, row.kind);
            if (matches[id] === "ask") {
                classification.reason =
                    choice === "ask" || meta.source === "ask_user" ? "needs_review" : "source_mismatch";
            }
        }
        return [];
    });
    return { matches, decisions, candidates, reviews };
}
