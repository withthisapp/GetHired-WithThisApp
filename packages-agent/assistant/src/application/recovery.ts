/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Recovery
 */

import { recoveryTopic, type Field } from "@get-hired/career-application";
import { startTask, type ModelClient } from "@get-hired/agent-runtime";

export type MenuSample = { labels: string[]; searchable: boolean; moreQueries?: boolean };
export type MenuDecision =
    | { action: "select_option"; index: number }
    | { action: "refine_search"; query: string }
    | { action: "wait" | "request_review" };

// Only structural terms and equality relationships cross the model boundary.
// Unique words (including campuses, cities and company names) stay local.
// Extra, missing or reordered identifying words cannot authorize a click.
export function menuRecovery(field: Field, value: string, { labels, searchable, moreQueries }: MenuSample) {
    const topic = recoveryTopic(field);
    if (
        !topic ||
        !value.trim() ||
        value.length > 160 ||
        labels.length > 30 ||
        labels.some((s) => !s || s.length > 160)
    ) {
        return;
    }
    const aliases: Record<string, string> = {};
    const connectors = new Set<string>();
    if (topic === "school") {
        Object.assign(aliases, { university: "university", univ: "university", college: "college", of: "of" });
        connectors.add("at");
        connectors.add("the");
    } else if (topic === "degree") {
        Object.assign(aliases, {
            bachelor: "bachelor",
            master: "master",
            of: "of",
            arts: "arts",
            science: "science",
            ba: "bachelor of arts",
            ma: "master of arts",
            bs: "bachelor of science",
            ms: "master of science",
        });
    } else if (topic === "employer") {
        Object.assign(aliases, { limited: "limited", ltd: "limited", llc: "llc", inc: "inc", corp: "corp" });
        connectors.add("the");
    } else {
        Object.assign(aliases, { saint: "saint", st: "saint", mount: "mount", mt: "mount" });
    }
    const words = new Map<string, number>();
    function shape(label: string) {
        const tokens = label
            .normalize("NFKC")
            .toLowerCase()
            .replace(/\b([a-z])\.([a-z])\./g, "$1$2")
            .split(/[\s‐‑–—-]+/)
            .filter(Boolean);
        const identity: string[] = [];
        const pattern = tokens.map((token, i) => {
            const term = token.replace(/[.,]$/, "");
            if (connectors.has(term) && (term === "the" ? i === 0 : i > 0 && i < tokens.length - 1)) {
                return term;
            }
            if (Object.hasOwn(aliases, term)) {
                identity.push(aliases[term]!);
                return term;
            }
            if (!words.has(term)) {
                words.set(term, words.size);
            }
            const key = "word" + words.get(term);
            identity.push(key);
            return key;
        });
        return { pattern: pattern.join(" "), identity: identity.join(" ") };
    }
    const target = shape(value);
    if (!target.identity || (topic !== "degree" && !words.size)) {
        return;
    }
    const equivalents = labels.flatMap((label, index) => {
        const candidate = shape(label);
        return candidate.identity === target.identity ? [{ index, pattern: candidate.pattern }] : [];
    });
    if (equivalents.length > 1) {
        return;
    }
    const candidate = equivalents[0];
    if (!candidate && moreQueries) {
        return;
    }
    const actions = new Map<string, MenuDecision>();
    if (candidate) {
        actions.set("select_option", { action: "select_option", index: candidate.index });
    }
    const parts = value.trim().split(/[\s‐‑–—-]+/);
    if (searchable && parts.length > 1 && topic !== "degree") {
        if (topic === "school" && parts.length > 2) {
            actions.set("search_campus", { action: "refine_search", query: parts.slice(-2).join(" ") });
        }
        const keyword = parts
            .filter(
                (part) =>
                    /^[\p{L}\p{N}]{4,}$/u.test(part) &&
                    !Object.hasOwn(aliases, part.toLowerCase()) &&
                    !connectors.has(part.toLowerCase()),
            )
            .sort((a, b) => b.length - a.length)[0];
        if (keyword && (topic !== "location" || !value.includes(","))) {
            actions.set("search_keyword", { action: "refine_search", query: keyword });
        }
        if (topic === "location" && value.split(",").length > 2) {
            actions.set("search_locality", {
                action: "refine_search",
                query: value.split(",").slice(0, 2).join(",").trim(),
            });
        }
    }
    if (!actions.size) {
        return;
    }
    if (searchable) {
        actions.set("wait", { action: "wait" });
    }
    const review = { action: "request_review" } as const;
    actions.set("request_review", review);
    return async (client: ModelClient): Promise<MenuDecision> => {
        const { answers, inspect } = await startTask(client, "option").decide(
            "select_option",
            JSON.stringify({ topic, target: target.pattern, candidate: candidate?.pattern, results: labels.length }),
            [
                {
                    type: "choice",
                    name: "recovery",
                    choices: Array.from(actions.keys(), (action) => ({ value: action })),
                    instructions:
                        "The search did not produce an exact selection. Equal word numbers mean identical private tokens. " +
                        "Select only a unique equivalent with the same institution, campus, qualification, legal entity or locality. " +
                        "Reject ambiguous abbreviations. Otherwise choose a local search by campus suffix, distinctive keyword or locality, " +
                        "wait for delayed results, or request_review if uncertain. Search never authorizes a selection.",
                },
            ],
        );
        const decision = inspect("recovery", 0.95, [field.id]);
        if (answers.length !== 1 && decision.reason === "accepted") {
            decision.reason = "invalid";
        }
        if (decision.reason !== "accepted" || !decision.choice) {
            return review;
        }
        if (decision.choice === "request_review") {
            decision.reason = "needs_review";
        }
        return actions.get(decision.choice) ?? review;
    };
}
