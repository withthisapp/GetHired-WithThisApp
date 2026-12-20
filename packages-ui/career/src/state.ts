/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description State
 */

import type { AnswerChange, SavedAnswer } from "@get-hired/career-profile/answers";
import type { CareerAPI, CareerChange, CareerProfile, Details, ProfileReply } from "@get-hired/career-profile";
import { useEffect, useRef, useState, type RefObject, useCallback } from "react";

const storageKey = "assistant-contact-v1";

export function useDetails(career: CareerAPI) {
    const [details, setDetails] = useState<Details | null>();
    const generation = useRef(0);
    const [warning, setWarning] = useState("");
    const load = useCallback(async () => {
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
    }, [career]);
    useEffect(() => {
        void load();
    }, [load]);
    async function save(values: Details) {
        const current = ++generation.current;
        if (!(await career.saveDetails(values)) || current !== generation.current) {
            return false;
        }
        setDetails(values);
        return true;
    }
    return { details, load, save, warning };
}

export function useSavedAnswers(career: CareerAPI) {
    const [items, set] = useState<SavedAnswer[]>([]);
    const [ready, mark] = useState(false);
    const [error, warn] = useState("");
    const generation = useRef(0);
    const refresh = useCallback(
        async (change?: AnswerChange) => {
            const current = ++generation.current;
            const next = await career.answers(change).catch(() => null);
            if (current !== generation.current) {
                return false;
            }
            warn(next ? "" : "Could not access saved answers. Try again.");
            if (next) {
                set(next);
            }
            mark(true);
            return !!next;
        },
        [career],
    );
    useEffect(() => {
        void refresh();
    }, [refresh]);
    return { items, error, refresh, ready };
}

export type ContactInfo = ReturnType<typeof useDetails>;
export type SavedAnswers = ReturnType<typeof useSavedAnswers>;

type Suggestion = {
    change: CareerChange;
    text: string;
    status: "Pending" | "Saved" | "Skipped" | "Replaced" | "Outdated";
};
type ChatTurn = {
    message: string;
    reply: string;
    items: Suggestion[];
    reviewed?: Extract<ProfileReply, { ok: true }>["reviewed"];
};

function sameTarget(a: CareerChange, b: CareerChange) {
    if (a.action !== b.action) {
        return false;
    }
    if ("id" in a && "id" in b) {
        return a.id === b.id;
    }
    return JSON.stringify(a) === JSON.stringify(b);
}

export function useProfileChat(career: CareerAPI, composer: RefObject<HTMLInputElement | null>) {
    const [updated, saved] = useState<CareerProfile>();
    const [profile, setProfile] = useState<CareerProfile>();
    const [history, setHistory] = useState<ChatTurn[]>([]);
    const [busy, setBusy] = useState<"sending" | "saving">();
    const [error, setError] = useState("");
    const batch = history.findLast((turn) => turn.items.some((item) => item.status === "Pending"));
    const active = batch?.items.find((item) => item.status === "Pending");

    async function send(message: string) {
        if (busy) {
            return false;
        }
        setError("");
        setBusy("sending");
        try {
            const snapshot = await career.read();
            if (!snapshot.ok) {
                setError("Could not load your career profile.");
                return false;
            }
            const current = snapshot.profile;
            // Keep the current suggestion first for follow-ups. Only display text crosses the model boundary.
            const context = history.slice(-5).map(({ message: prompt, reply, items }) => ({
                message: prompt,
                reply,
                suggestions: items
                    .slice()
                    .sort((a, b) => Number(b === active) - Number(a === active))
                    .map((item) => (item === active ? "Current" : item.status) + " · " + item.text)
                    .join("\n")
                    .slice(0, 5000),
            }));
            const result = await career.chat({ revision: current.revision, message, history: context });
            if (!result.ok) {
                setError(result.message);
                return false;
            }
            const { preview } = await import("./proposal.ts");
            const items: Suggestion[] = result.changes.map((change) => {
                const { title, before, after } = preview(current, change);
                return { change, text: [title, before, after].filter(Boolean).join(" → "), status: "Pending" };
            });
            const prior: ChatTurn[] = history.map((turn) => ({
                ...turn,
                items: turn.items.map((item) => {
                    if (item.status !== "Pending") {
                        return item;
                    }
                    if (current.revision !== profile?.revision) {
                        return { ...item, status: "Outdated" };
                    }
                    if (items.some((next) => sameTarget(next.change, item.change))) {
                        return { ...item, status: "Replaced" };
                    }
                    return item;
                }),
            }));
            setHistory([...prior, { message, reply: result.reply, items, reviewed: result.reviewed }]);
            setProfile(current);
            return true;
        } catch {
            setError("Could not get a reply. Please try again.");
            return false;
        } finally {
            setBusy(undefined);
            composer.current?.focus();
        }
    }

    function decide(status: "Saved" | "Skipped" | "Outdated") {
        setHistory(
            history.map((turn) => ({
                ...turn,
                items: turn.items.map((item) =>
                    item === active || (status === "Outdated" && item.status === "Pending")
                        ? { ...item, status }
                        : item,
                ),
            })),
        );
        composer.current?.focus();
    }

    async function confirm() {
        if (!active || !profile || busy) {
            return;
        }
        setBusy("saving");
        setError("");
        try {
            const result = await career.update({ revision: profile.revision, change: active.change });
            if (!result.ok) {
                if (result.reason === "conflict") {
                    decide("Outdated");
                }
                setError(
                    result.reason === "conflict"
                        ? "Profile changed. Request fresh suggestions."
                        : "Could not save this change. Check your profile and try again.",
                );
                return;
            }
            setProfile(result.profile);
            saved(result.profile);
            decide("Saved");
        } catch {
            setError("Could not verify this update. Check your profile before retrying.");
        } finally {
            setBusy(undefined);
        }
    }

    return {
        active: !!(history.length || busy || error),
        updated,
        send,
        busy,
        error,
        history,
        profile,
        batch,
        item: active,
        confirm,
        skip() {
            setError("");
            decide("Skipped");
        },
        cancel: career.cancelChat,
        close() {
            setError("");
            setProfile(undefined);
            setHistory([]);
            composer.current?.focus();
        },
    };
}
