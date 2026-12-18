/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Questions
 */

import type { CareerAPI, CareerChange, CareerProfile, ProfileQuestion } from "@get-hired/career-profile";
import { ArrowLeft, Sparkles } from "lucide-react";
import { SudoButton } from "@sudoui-react/button/styled";
import { useEffect, useRef, useState } from "react";
import { ReviewLauncher } from "./profile/review-launcher.tsx";
import { Question } from "./profile/question.tsx";
import { CheckBullets } from "./profile/check-bullets.tsx";
import { keyFor, useQuestions } from "./profile/use-questions.ts";

export function ProfileAgent({
    career,
    profile,
    open,
    toggle,
    confirm,
    busy,
}: {
    career: Pick<CareerAPI, "checkProfile" | "cancelProfileCheck">;
    profile: CareerProfile;
    open: boolean;
    toggle: (value: boolean) => void;
    confirm: (change: CareerChange) => void;
    busy: boolean;
}) {
    const review = useQuestions(career, profile);
    const { editing, ready, error, queue, current, note, setEditing } = review;
    const [choosing, setChoosing] = useState(false);
    const launcher = useRef<HTMLElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        if (open && (choosing || !current)) {
            heading.current?.focus();
        }
    }, [open, choosing, current]);

    function start(kind?: ProfileQuestion["kind"]) {
        review.setPriority(kind);
        toggle(true);
    }
    if (!open) {
        return (
            <ReviewLauncher
                profile={profile}
                busy={busy}
                launcher={launcher}
                review={review}
                start={start}
                choose={() => {
                    setChoosing(true);
                    start();
                }}
            />
        );
    }
    const getReviewPanel = () => {
        if (choosing) {
            return (
                <CheckBullets
                    career={career}
                    profile={profile}
                    done={(items) => {
                        setChoosing(false);

                        if (items) {
                            review.addQuestions(items);
                        }
                    }}
                />
            );
        }
        if (!ready) {
            return <p role="status">Checking your profile locally…</p>;
        }
        if (error) {
            return (
                <div role="alert">
                    {error}{" "}
                    <button
                        type="button"
                        className="cp-link"
                        onClick={review.retry}
                    >
                        Retry
                    </button>
                </div>
            );
        }
        return (
            <>
                {note && <p role="status">{note}</p>}
                {current ? (
                    <>
                        <small>
                            {queue.length} remaining · {review.isSuggestion ? "AI suggestion" : "Local check"} · Answers
                            stay local. Only confirmed changes are saved.
                        </small>
                        <div onInput={() => void setEditing(true)}>
                            <Question
                                key={profile.revision + keyFor(current)}
                                question={current}
                                profile={profile}
                                busy={busy}
                                confirm={confirm}

                                skip={review.skip}
                                reviewing={() => void setEditing(true)}
                            />
                        </div>
                    </>
                ) : (
                    <p role="status">No more questions for now.</p>
                )}
                {!editing && (
                    <div className="cp-row cp-more">
                        {review.hasSkipped && (
                            <button
                                className="cp-link"
                                type="button"
                                disabled={busy}
                                onClick={review.revisit}
                            >
                                Revisit skipped questions
                            </button>
                        )}
                        {profile.facts.some((f) => f.status === "confirmed") && (
                            <SudoButton
                                type="button"
                                variant="outline"
                                isDisabled={busy}
                                onClick={() => void setChoosing(true)}
                            >
                                <Sparkles size={15} />
                                Check bullets with AI
                            </SudoButton>
                        )}
                    </div>
                )}
            </>
        );
    };
    return (
        <section className="cp-panel cp-questions cp-editor">
            <div className="cp-row">
                <h2
                    tabIndex={-1}
                    ref={heading}
                >
                    Profile Agent
                </h2>
                <button
                    type="button"
                    disabled={busy}
                    className="cp-link"
                    onClick={() => {
                        setChoosing(false);
                        setEditing(false);
                        toggle(false);
                        requestAnimationFrame(() => launcher.current?.querySelector("button")?.focus());
                    }}
                >
                    <ArrowLeft size={15} />
                    Back to profile
                </button>
            </div>
            {getReviewPanel()}
        </section>
    );
}
