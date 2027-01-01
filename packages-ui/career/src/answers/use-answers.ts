/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Answers
 * @description Use Answers
 */

import { memoryIssue, type AnswerChange, type Lifetime, type ApplicationFact } from "@get-hired/career-profile/answers";
import { useLayoutEffect, useRef, useState } from "react";
import type { SavedAnswers } from "../state.ts";

export interface AnswerEdit {
    updated: number;
    id: string;
    text: string;
    removing: boolean;
    lifetime?: Lifetime | undefined;
}

function scopeOf(answer: ApplicationFact) {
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
    const panel = useRef<HTMLDetailsElement>(null);
    const target = useRef<number | undefined>(undefined);
    useLayoutEffect(() => {
        const root = panel.current;
        if (!root || busy || target.current === undefined) {
            return;
        }
        const rows = root.querySelectorAll(".cp-answer");
        const row = rows[Math.min(target.current, rows.length - 1)];
        const next =
            row?.querySelector<HTMLElement>("input:enabled, button:enabled") ??
            root.querySelector<HTMLElement>('input[type="search"]:enabled') ??
            root.querySelector("summary");
        next?.focus();
        target.current = undefined;
    }, [busy, editing, answers.items]);
    const needle = query.trim().toLowerCase();
    const items = answers.items.filter((answer) => {
        return (
            (!issues || memoryIssue(answer)) &&
            (scope === "all" || scope === scopeOf(answer)) &&
            [
                answer.question,
                answer.meaning.subject,
                ...answer.meaning.queries,
                ...answer.meaning.qualifiers.flatMap(({ name, value }) => [name, value]),
                answer.job,
                answer.answer,
                answer.company,
                answer.proposed,
                answer.condition,
            ]
                .join(" ")
                .toLowerCase()
                .includes(needle)
        );
    });
    const selected = items.flatMap((answer) =>
        checked.includes(answer.id) && !answer.proposed ? [{ id: answer.id, updated: answer.updated }] : [],
    );

    async function apply(change: AnswerChange, success: string) {
        if (busy) {
            return false;
        }
        lock(true);
        try {
            const ok = await answers.refresh(change);
            if (ok) {
                if (change.action !== "renew") {
                    target.current = items.findIndex((item) => item.id === change.id);
                }
                notify(success);
            }
            return ok;
        } finally {
            lock(false);
        }
    }

    async function renew() {
        if (await apply({ action: "renew", items: selected, lifetime }, "Review dates updated.")) {
            select(checked.filter((id) => !selected.some((item) => item.id === id)));
        }
    }

    async function resolve(answer: ApplicationFact, accept: boolean) {
        await apply(
            { action: "resolve", id: answer.id, updated: answer.updated, accept },
            accept ? "New answer confirmed." : "Previous answer confirmed.",
        );
    }

    function begin(answer: ApplicationFact, removing: boolean) {
        notify("");
        edit({ id: answer.id, updated: answer.updated, text: answer.answer, lifetime: answer.lifetime, removing });
    }

    async function save(draft: AnswerEdit) {
        const ok = draft.removing
            ? await apply({ action: "remove", id: draft.id, updated: draft.updated }, "Answer removed.")
            : await apply(
                  {
                      action: "edit",
                      id: draft.id,
                      updated: draft.updated,
                      answer: draft.text,
                      lifetime: draft.lifetime,
                  },
                  "Answer updated.",
              );
        if (ok) {
            edit(undefined);
        }
    }
    return {
        panel,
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
        renewal: {
            excluded: checked.length - selected.length,
            count: selected.length,
            lifetime,
            schedule,
            renew,
            clear: () => void select([]),
        },
    };
}

export type AnswerState = ReturnType<typeof useAnswers>;
