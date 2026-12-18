/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Answers
 * @description Use Answers
 */

import { memoryIssue, type AnswerChange, type Lifetime, type SavedAnswer } from "@get-hired/career-profile/answers";
import { useState } from "react";
import type { SavedAnswers } from "../state.ts";

export interface AnswerEdit {
    id: string;
    text: string;
    removing: boolean;
    lifetime?: Lifetime | undefined;
}

function scopeOf(answer: SavedAnswer) {
    if (answer.jobId) {
        return "job";
    }
    if (answer.company) {
        return "company";
    }
    return "shared";
}

export function useAnswers(answers: SavedAnswers) {
    const [editing, edit] = useState<AnswerEdit>();
    const [busy, lock] = useState(false);
    const [checked, select] = useState<string[]>([]);
    const [lifetime, schedule] = useState<Lifetime>("90");
    const [message, notify] = useState("");
    const [query, search] = useState("");
    const [scope, filter] = useState("all");
    const [issues, review] = useState(false);
    const needle = query.trim().toLowerCase();
    const items = answers.items.filter((answer) => {
        return (
            (!issues || memoryIssue(answer)) &&
            (scope === "all" || scope === scopeOf(answer)) &&
            [answer.question, answer.job, answer.answer, answer.company, answer.proposed, answer.condition]
                .join(" ")
                .toLowerCase()
                .includes(needle)
        );
    });
    const selected = items.flatMap((answer) =>
        checked.includes(answer.id) && !answer.proposed && answer.updated !== undefined
            ? [{ id: answer.id, updated: answer.updated }]
            : [],
    );

    async function apply(change: AnswerChange, success: string) {
        if (busy) {
            return false;
        }
        lock(true);
        try {
            const ok = await answers.refresh(change);
            if (ok) {
                notify(success);
            }
            return ok;
        } finally {
            lock(false);
        }
    }

    async function renew() {
        if (await apply({ action: "renew", items: selected, lifetime }, "Review dates updated.")) {
            select([]);
        }
    }

    async function resolve(answer: SavedAnswer, accept: boolean) {
        if (answer.updated !== undefined) {
            await apply(
                { action: "resolve", id: answer.id, updated: answer.updated, accept },
                accept ? "New answer confirmed." : "Previous answer confirmed.",
            );
        }
    }

    function begin(answer: SavedAnswer, removing: boolean) {
        notify("");
        edit({ id: answer.id, text: answer.answer, lifetime: answer.lifetime, removing });
    }

    async function save(draft: AnswerEdit) {
        const ok = draft.removing
            ? await apply({ action: "remove", id: draft.id }, "Answer removed.")
            : await apply(
                  { action: "edit", id: draft.id, answer: draft.text, lifetime: draft.lifetime },
                  "Answer updated.",
              );
        if (ok) {
            edit(undefined);
        }
    }
    return {
        items,
        editing,
        busy,
        message,
        checked,
        select,
        resolve,
        begin,
        edit,
        save,
        filters: { scope, filter, issues, review, query, search },
        renewal: { count: selected.length, lifetime, schedule, renew, clear: () => void select([]) },
    };
}

export type AnswerState = ReturnType<typeof useAnswers>;
