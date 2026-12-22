/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Decision Log
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { LunaDecision } from "@get-hired/agent-settings";
import type { Field } from "@get-hired/career-application";

function describe({ choice, confidence, reason }: LunaDecision, label?: string) {
    return [
        label,
        choice?.replaceAll("_", " "),
        confidence !== undefined && Math.round(confidence * 100) + "%",
        reason !== "accepted" && reason !== choice && "(" + reason.replaceAll("_", " ") + ")",
    ]
        .filter(Boolean)
        .join(" ");
}

export function decisionLog(target: Field[], result: Awaited<ReturnType<AssistantAPI["run"]>>) {
    const lines: string[] = [];
    if (result.kind === "plan" && result.decision) {
        lines.push("Step · " + result.decision);
    }
    const matches: LunaDecision[] = [];
    for (const { feature, outcome, decisions } of result.calls ?? []) {
        if (feature === "flow") {
            const plan = decisions.flatMap((decision) => {
                if (decision.slot === "action") {
                    return [describe(decision)];
                }
                if (decision.slot === "stage" || decision.slot === "intent") {
                    return [describe(decision, decision.slot)];
                }
                return [];
            });
            lines.push("Plan · " + (plan.join(" · ") || outcome));
        } else if (feature === "option") {
            for (const decision of decisions) {
                if (decision.slot === "recovery") {
                    lines.push("Recovery · " + describe(decision));
                }
            }
        } else if (feature === "match") {
            if (outcome !== "success") {
                lines.push("Match · " + outcome);
            }
            matches.push(...decisions.filter(({ slot }) => /^(f|source)\d+$/.test(slot)));
        }
    }
    if (result.kind !== "matches") {
        return lines;
    }
    for (const field of target) {
        const checks = matches.filter((decision) => decision.fieldIds?.includes(field.id));
        const classification = checks.find(({ slot }) => slot.startsWith("f"));
        const origin = checks.find(({ slot }) => slot.startsWith("source"));
        const item = result.decisions?.[field.id];
        if (!item) {
            if (classification) {
                lines.push("Match · " + describe(classification));
            }
            continue;
        }
        const mapping = result.matches[field.id];
        const getMappingLabel = () => {
            if (typeof mapping === "object") {
                if (mapping.confirm) {
                    return "Confirm saved answer";
                }
                return "Saved answer";
            }
            return mapping;
        };
        const source = item.context
            ? [
                  item.context.kind,
                  item.context.country,
                  item.context.rechecked && "Rechecked",
                  item.context.approved ? "Conditions match" : "Needs review",
              ]
                  .filter(Boolean)
                  .join(" · ")
            : (item.column ?? getMappingLabel());
        // Approved answer reuse has its own confidence, independent of the initial classification.
        const rejected = typeof mapping !== "object" && classification && classification.reason !== "accepted";
        const confidence = rejected
            ? describe(classification)
            : Math.round(((typeof mapping === "object" && item.reuse) || item.confidence) * 100) + "%";
        const lifetime = item.lifetime === "always" ? "No expiry" : item.lifetime && item.lifetime + " days";
        let route;
        if (origin && origin.reason !== "accepted" && origin.reason !== "missing") {
            route = describe(origin, "Source");
        } else if (item.source && item.source !== "saved_answer" && item.sourceConfidence !== undefined) {
            route = item.source.replaceAll("_", " ") + " " + Math.round(item.sourceConfidence * 100) + "%";
        }
        lines.push(
            [
                field.label,
                rejected && classification.choice === source ? undefined : source,
                confidence,
                route,
                item.relation,
                item.reuse && mapping === "ask" && "Reuse declined",
                item.scope,
                lifetime,
                item.cached && "Cached",
            ]
                .filter(Boolean)
                .join(" · "),
        );
    }
    return lines;
}
