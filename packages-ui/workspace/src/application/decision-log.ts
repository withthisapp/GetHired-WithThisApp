/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Decision Log
 */

import type { Result } from "@get-hired/agent-assistant";
import type { Field } from "@get-hired/career-application";
export function decisionLog(target: Field[], result: Extract<Result, { kind: "matches" }>) {
    return target.flatMap((field) => {
        const item = result.decisions?.[field.id];
        if (!item) {
            return [];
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
        const confidence = Math.round(((typeof mapping === "object" && item.reuse) || item.confidence) * 100) + "%";
        const lifetime = item.lifetime === "always" ? "No expiry" : item.lifetime && item.lifetime + " days";
        const route =
            item.source && item.source !== "saved_answer" && item.sourceConfidence !== undefined
                ? item.source.replaceAll("_", " ") + " " + Math.round(item.sourceConfidence * 100) + "%"
                : undefined;
        return [
            [
                field.label,
                source,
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
        ];
    });
}
