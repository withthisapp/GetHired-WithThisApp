/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description State
 */

import type { AnswerChange, SavedAnswer } from "@get-hired/career-profile/answers";
import type { CareerAPI, Details } from "@get-hired/career-profile";
import { useEffect, useRef, useState } from "react";

const storageKey = "assistant-contact-v1";

export function useDetails(career: CareerAPI) {
    const [details, setDetails] = useState<Details | null>();
    const [warning, setWarning] = useState("");
    async function load() {
        setDetails(undefined);
        setWarning("");
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw !== null) {
                const imported = await career.readDetails(JSON.parse(raw));
                if (imported) {
                    setDetails(imported);
                    localStorage.removeItem(storageKey);
                    return;
                }
                setWarning("Could not import previous details. The original is still on this device.");
            }
        } catch {
            setWarning("Could not migrate previous details. Check the saved values before editing.");
        }
        setDetails(await career.readDetails().catch(() => null));
    }
    useEffect(() => { void load(); }, [career]);
    async function save(values: Details) {
        if (!await career.saveDetails(values)) return false;
        setDetails(values);
        return true;
    }
    return { details, load, save, warning };
}

export function useSavedAnswers(career: CareerAPI) {
    const [items, set] = useState<SavedAnswer[]>([]);
    const [error, warn] = useState("");
    const generation = useRef(0);
    async function refresh(change?: AnswerChange) {
        const current = ++generation.current;
        const next = await career.answers(change).catch(() => null);
        if (current !== generation.current) return false;
        warn(next ? "" : "Could not access saved answers. Try again.");
        if (next) set(next);
        return !!next;
    }
    useEffect(() => { void refresh(); }, [career]);
    return { items, error, refresh };
}

export type ContactInfo = ReturnType<typeof useDetails>;
export type SavedAnswers = ReturnType<typeof useSavedAnswers>;
