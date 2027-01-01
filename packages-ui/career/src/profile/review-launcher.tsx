/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Review Launcher
 */

import type { CareerProfile, ProfileQuestion } from "@get-hired/career-profile";
import type { Ref } from "react";
import { MessagesSquare, Sparkles } from "lucide-react";
import type { useQuestions } from "./use-questions.ts";
import { SudoButton } from "@sudoui-react/button/styled";

const issueNames: Record<ProfileQuestion["kind"], string> = {
    first: "Start your profile",
    dates: "Missing dates",
    timeline: "Overlapping dates",
    contribution: "Missing highlights",
    review: "Needs confirmation",
    disputed: "Disputed claims",
    metrics: "Conflicting numbers",
    duplicate: "Repeated highlights",
    ownership: "Clarify ownership",
    outcome: "Clarify results",
    conflict: "Possible conflicts",
};

export function ReviewLauncher({
    profile,
    launcher,
    busy,
    review,
    start,
    choose,
}: {
    profile: CareerProfile;
    launcher: Ref<HTMLElement>;
    busy: boolean;
    review: Pick<ReturnType<typeof useQuestions>, "queue" | "ready" | "error" | "current" | "hasSkipped" | "retry">;
    start(kind?: ProfileQuestion["kind"]): void;
    choose(): void;
}) {
    const { queue, ready, error, current, hasSkipped } = review;
    const issues = new Map<ProfileQuestion["kind"], ProfileQuestion[]>();
    for (const q of queue) {
        if (!issues.has(q.kind)) {
            issues.set(q.kind, []);
        }
        issues.get(q.kind)!.push(q);
    }
    const getQuestionList = () => {
        if (!ready) {
            return <p>Checking your profile locally…</p>;
        }
        if (error) {
            return (
                <p role="alert">
                    {error}{" "}
                    <button type="button" className="cp-link" onClick={review.retry}>
                        Retry
                    </button>
                </p>
            );
        }
        if (!queue.length) {
            return <p>{hasSkipped ? "You have skipped questions." : "No gaps found by local checks."}</p>;
        }
        return (
            <div className="cp-issues">
                {Array.from(issues, ([kind, items]) => {
                    const names = new Set(
                        items.map((q) => {
                            const id = profile.facts.find((f) => f.id === q.target)?.experienceId ?? q.target;
                            return profile.experiences.find((e) => e.id === id)?.title;
                        }),
                    );
                    return (
                        <button key={kind} type="button" disabled={busy} onClick={() => void start(kind)}>
                            <span>
                                <strong>{issueNames[kind]}</strong>
                                <small>
                                    {kind === "first"
                                        ? "Add your first job or project with guidance."
                                        : [...names].slice(0, 2).join(", ") +
                                          (names.size > 2 ? " +" + (names.size - 2) + " more" : "")}
                                </small>
                            </span>
                            {kind !== "first" && <b>{items.length}</b>}
                        </button>
                    );
                })}
            </div>
        );
    };
    const getContinueLabel = () => {
        if (current?.kind === "first") {
            return "Start with guidance";
        }
        if (queue.length) {
            return "Review questions (" + queue.length + ")";
        }
        return "Open profile check";
    };
    return (
        <section ref={launcher} className="cp-agent">
            <h2>
                <MessagesSquare size={18} />
                Profile Agent
            </h2>
            {getQuestionList()}
            <div className="cp-row">
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={busy || !ready}

                    onClick={() => void start()}
                >
                    {getContinueLabel()}
                </SudoButton>
                {profile.facts.some((f) => f.status === "confirmed") && (
                    <button
                        type="button"
                        className="cp-link"
                        disabled={busy || !ready}

                        onClick={choose}
                    >
                        <Sparkles size={14} />
                        AI review
                    </button>
                )}
            </div>
        </section>
    );
}
