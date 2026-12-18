/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Interpret
 */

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
type Classification = NonNullable<ReturnType<Batch["decision"]>>;

function memoryPolicy(meta: FieldDecision, decision: Batch["decision"], i: number) {
    const scope = decision("scope" + i),
        ttl = decision("ttl" + i);
    if (
        scope &&
        (scope.confidence >= thresholds.scope ||
            scope.choice === "dependent" ||
            (scope.choice === "job" && scope.confidence >= 0.6))
    ) {
        meta.scope = (["dependent", "job", "company", "shared"] as const).find((s) => s === scope.choice);
    }
    if (ttl && ttl.confidence >= thresholds.lifetime) {
        meta.lifetime = lifetimes.find((v) => v === ttl.choice);
    }
}

function compareAnswers(batch: Batch, i: number, meta: FieldDecision) {
    const { comparisons, answers, decision } = batch;
    const comparisonsForField = (comparisons[i] ?? []).map(({ index, kind, name }) => {
        const checks = answers.filter((answer) => answer.name === name);
        const check = checks.length === 1 ? checks[0] : undefined;
        let result;
        if (kind === "convertible") {
            if (check?.type === "predicate") {
                result = { choice: kind, confidence: check.probability };
            } else {
                result = undefined;
            }
        } else {
            result = decision(name);
        }
        return { index, kind, result };
    });
    if (comparisonsForField.length === 1) {
        const choice = comparisonsForField[0]?.result?.choice;
        if (choice === "context_dependent" || choice === "different" || choice === "insufficient_evidence") {
            meta.relation = choice;
        }
    }

    return comparisonsForField.filter(
        ({ result, kind }) => result && result.choice === kind && result.confidence >= thresholds.suggest,
    );
}

function routeField(route: FieldDecision["source"], classification: Classification, kind: Field["kind"]): Mapping {
    const { choice, confidence } = classification;
    if (!(confidence >= thresholds.classification)) {
        return "ask";
    }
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
export function interpretFields(pending: Field[], batch: Batch) {
    const { input, alternatives, classifications, options, decision } = batch;
    const matches: Record<string, Mapping> = {};
    const decisions: Record<string, FieldDecision> = {};
    const candidates = input.flatMap((row, i) => {
        const field = pending[i];
        if (!field) {
            return [];
        }
        const { id } = field;
        matches[id] = "manual";
        const classification = decision(row.field);
        if (!classification || !classifications[i]?.choices.some((c) => c.value === classification.choice)) {
            return [];
        }
        const meta: FieldDecision = { confidence: classification.confidence };
        decisions[id] = meta;
        const source = decision("source" + i);
        if (!row.section && source && source.confidence >= thresholds.source) {
            meta.source = options[i]?.find((o) => o.value === source.choice)?.value;
            meta.sourceConfidence = source.confidence;
        }
        if (
            meta.source === "manual_only" ||
            (classification.choice === "manual" && classification.confidence >= thresholds.classification)
        ) {
            return [];
        }
        matches[id] = "ask";
        if (row.section) {
            meta.column = columns.find(
                (c) => c === classification.choice && classification.confidence >= thresholds.classification,
            );
            if (meta.column) {
                matches[id] = "fact";
            }
            return [];
        }

        memoryPolicy(meta, decision, i);
        if (meta.scope === "dependent") {
            return [];
        }
        const compatible =
            (!meta.scope || meta.scope === "shared") &&
            (classification.confidence < thresholds.classification ||
                ["fact", "preference", "temporaryPreference", "ask"].includes(classification.choice));

        const positive = compareAnswers(batch, i, meta);
        if (compatible && positive.length > 1) {
            meta.relation = "insufficient_evidence";
            return [];
        }
        if (compatible && positive.length === 1 && positive[0]) {
            const { index, result, kind } = positive[0];
            meta.relation = kind;
            meta.reuse = result!.confidence;
            return [
                {
                    ...row,
                    index,
                    relation: kind,
                    savedQuestion: alternatives[index]!.label,
                    confirm: result!.confidence < thresholds.equivalent,
                },
            ];
        }

        matches[id] = routeField(meta.source, classification, row.kind);
        return [];
    });
    return { matches, decisions, candidates };
}
