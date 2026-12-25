/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Interpret
 */

import { applicationFields } from "@get-hired/career-profile";
import {
    columns,
    comparisonKind,
    dependent,
    fieldPolicy,
    type Field,
    type FieldDecision,
    type Mapping,
} from "@get-hired/career-application";
import { meaningOf, type Match } from "./decisions.ts";

// Sol chooses the meaning. This layer limits references to offered records,
// profile keys and columns that are valid for the live control.
export function interpretMatch(
    field: Field,
    plan: Match,
    facts: { id: string; question: string }[],
): { mapping: Mapping; decision: FieldDecision } {
    const meaning = meaningOf(plan);
    const decision: FieldDecision = {
        confidence: plan.confidence,
        sourceConfidence: plan.confidence,
        source: "ask_user",
    };
    const result = (mapping: Mapping) => ({ mapping, decision });
    if (!meaning) {
        return result("ask");
    }
    decision.meaning = meaning;
    decision.retention = { scope: plan.remember, lifetime: plan.lifetime };
    if (meaning.context === "dependent") {
        decision.scope = "dependent";
    } else if (plan.remember !== "skip") {
        decision.scope = plan.remember;
    }
    decision.lifetime = plan.lifetime;
    if (field.section) {
        if (plan.confidence >= 0.9) {
            decision.column = columns.find((c) => c === plan.column);
        }
        return result(decision.column ? "fact" : "ask");
    }
    if (dependent(field) || meaning.purpose === "applicant") {
        return result("ask");
    }
    if (plan.equivalent.length > 1) {
        decision.relation = "insufficient_evidence";
        return result("ask");
    }
    const item = plan.equivalent.length === 1 ? facts[plan.equivalent[0]!] : undefined;
    const kind = item && comparisonKind(field, item.question);
    if (item && kind && plan.remember === "shared" && plan.confidence >= 0.6 && !fieldPolicy(field).contact) {
        decision.source = "saved_answer";
        decision.reuse = plan.confidence;
        decision.relation = kind;
        return result({
            answerId: item.id,
            ...(kind === "convertible" && { convert: true }),
            ...(plan.confidence < 0.9 && { confirm: true }),
        });
    }
    if (plan.confidence < 0.9 || plan.equivalent.length) {
        return result("ask");
    }
    if (plan.purpose === "detail" && Object.hasOwn(applicationFields, plan.detail)) {
        const key = plan.detail as keyof typeof applicationFields;
        decision.source = key === "yearsExperience" ? "deterministic_calculation" : "profile_detail";
        return result(key);
    }
    if (plan.purpose === "narrative" && field.kind !== "select") {
        decision.source = "sol_generation";
        return result("question");
    }
    return result("ask");
}
