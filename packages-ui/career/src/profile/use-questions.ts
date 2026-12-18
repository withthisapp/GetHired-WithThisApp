/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Use Questions
 */

import type { CareerProfile, CareerAPI, ProfileQuestion } from "@get-hired/career-profile";
import { useState, useEffect } from "react";

export const keyFor = (q: ProfileQuestion) => [q.kind, q.target, q.other].join("/");

export function useQuestions(career: Pick<CareerAPI, "checkProfile">, profile: CareerProfile) {
    const [local, setLocal] = useState<{ revision: number; items: ProfileQuestion[]; error?: string }>();
    const [extra, setExtra] = useState<ProfileQuestion[]>([]);
    const [skipped, setSkipped] = useState<string[]>([]);
    const [priority, setPriority] = useState<ProfileQuestion["kind"]>();
    const [editing, setEditing] = useState(false);
    const [note, setNote] = useState("");
    const [retry, setRetry] = useState(0);
    const { revision } = profile;
    useEffect(() => {
        let active = true;
        setNote("");
        setEditing(false);
        setExtra((prev) =>
            prev.filter((q) =>
                [q.target, q.other].every(
                    (id) => !id || profile.facts.some((f) => f.id === id && f.status === "confirmed"),
                ),
            ),
        );
        void career
            .checkProfile({ revision, mode: "local" })
            .then((result) => {
                if (active) {
                    setLocal(
                        result.ok
                            ? { revision, items: result.questions }
                            : { revision, items: [], error: result.message },
                    );
                }
            })
            .catch(() => {
                if (active) {
                    setLocal({ revision, items: [], error: "Could not check this profile." });
                }
            });
        return () => {
            active = false;
        };
    }, [career, profile, revision, retry]);
    const ready = local?.revision === revision;
    const all = ready ? [...extra, ...local.items] : [];
    const queue = all.filter((item) => !skipped.includes(keyFor(item)));
    const current = queue.find((q) => q.kind === priority) ?? queue[0];

    function addQuestions(items: ProfileQuestion[]) {
        const incoming = new Set(items.map(keyFor));
        setExtra((previous) => [...items, ...previous.filter((item) => !incoming.has(keyFor(item)))]);
        setSkipped((previous) => previous.filter((key) => !incoming.has(key)));
        setNote(items.length ? "New questions from your selected bullets." : "No additional questions found.");
    }

    function skip() {
        if (current) {
            setEditing(false);
            setSkipped([...skipped, keyFor(current)]);
        }
    }
    return {
        ready,
        error: ready ? local.error : undefined,
        queue,
        current,
        editing,
        note,
        hasSkipped: all.length > queue.length,
        isSuggestion: !!current && extra.includes(current),
        addQuestions,
        skip,
        setPriority,
        setEditing,
        retry: () => void setRetry((n) => n + 1),
        revisit: () => void setSkipped([]),
    };
}
