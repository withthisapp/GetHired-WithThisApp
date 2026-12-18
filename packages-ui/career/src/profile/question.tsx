/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Question
 */

import { formText } from "../form-text.ts";
import {
    conversationBullet,
    updateSchema,
    type CareerChange,
    type CareerFact,
    type CareerProfile,
    type Experience,
    type ProfileQuestion,
} from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ExperienceEditor } from "../editors.tsx";

const prompts: Record<ProfileQuestion["kind"], string> = {
    first: "Which role or project would you like to start with?",
    dates: "When did you work on this? Is it still current?",
    timeline: "These periods overlap for the same role. Which dates need a correction?",
    contribution: "What did you personally do in this role or project, and what changed as a result?",
    review: "Is this statement accurate, or would you change it?",
    disputed: "You marked this statement as disputed. What can you verify?",
    metrics: "These statements give different numbers. Which figure or timeframe needs clarification?",
    duplicate: "These bullets match. Should one be excluded or made more specific?",
    ownership: "What was your individual contribution to this work?",
    outcome: "What outcome can you verify? Include it in the bullet if you can.",
    conflict: "These claims may conflict. Which one needs more context or a correction?",
};
const describe = (e: Omit<Experience, "id">) =>
    [
        e.kind,
        e.title,
        e.organization ?? "Independent project",
        e.location,
        e.area,
        e.score,
        e.url,
        e.summary,
        e.role,
        e.courses?.join(", "),
        e.keywords?.join(", "),
        (e.start || "Unknown start") + " – " + (e.end || "Unknown end"),
    ]
        .filter(Boolean)
        .join(" · ");
const statuses = { confirmed: "Confirmed", unconfirmed: "Needs review", disputed: "Disputed", rejected: "Rejected" };

type Proposal = { change: CareerChange; before?: string | undefined; after: string; note: string };

function answerFor(profile: CareerProfile, change: CareerChange): Proposal {
    if (change.action === "editExperience" || change.action === "addExperience") {
        const current =
            change.action === "editExperience" ? profile.experiences.find((e) => e.id === change.id) : undefined;
        const count = profile.facts.filter((f) => f.experienceId === current?.id && f.status === "confirmed").length;
        return {
            change,
            before: current && describe(current),
            after: describe(change.fields),
            note: count
                ? count +
                  (count === 1 ? " confirmed bullet" : " confirmed bullets") +
                  " will need review again before use."
                : "This saves the experience to your profile.",
        };
    }
    if (change.action === "addFact") {
        return {
            change,
            after: change.fields.statement,
            note: "This adds a conversation bullet. Review it separately before using it in a resume.",
        };
    }
    if (change.action === "reviewFact" || change.action === "editFact") {
        const fact = profile.facts.find((f) => f.id === change.id)!;
        const before = statuses[fact.status] + " · " + fact.statement;
        if (change.action === "reviewFact") {
            return {
                change,
                before,
                after: statuses[change.status] + " · " + fact.statement,
                note:
                    change.status === "confirmed"
                        ? "This allows the bullet to be used in resumes and answers."
                        : "The bullet stays on file and will be excluded from future drafts.",
            };
        }
        return {
            change,
            before,
            after: "Needs review · " + change.fields.statement,
            note: "The original source note and tags stay in place. Review the revised bullet before using it.",
        };
    }
    throw new Error("Unsupported answer");
}

function BulletAnswer({
    profile,
    role,
    fact,
    propose,
}: {
    profile: CareerProfile;
    role: Experience;
    fact?: CareerFact | undefined;
    propose: (change: CareerChange) => void;
}) {
    const [text, setText] = useState(fact?.statement ?? "");
    const statement = text.trim();
    return (
        <form
            className="cp-editor"
            onSubmit={(event) => {
                event.preventDefault();
                if (!statement) {
                    return;
                }
                propose(conversationBullet(profile, role.id, statement, fact));
            }}
        >
            <label>
                {fact ? "Revised bullet" : "Your answer"}
                <textarea
                    rows={4}
                    required
                    maxLength={1500}
                    value={text}
                    onChange={(e) => void setText(e.target.value)}
                    placeholder="Describe the work in your own words."
                />
            </label>
            <div className="cp-actions">
                {fact && statement === fact.statement && (
                    <>
                        <SudoButton
                            type="button"
                            variant="ghost"
                            onClick={() => void propose({ action: "reviewFact", id: fact.id, status: "rejected" })}
                        >
                            Exclude this bullet
                        </SudoButton>
                        {fact.status !== "confirmed" && (
                            <SudoButton
                                type="button"
                                variant="outline"
                                onClick={() => void propose({ action: "reviewFact", id: fact.id, status: "confirmed" })}
                            >
                                Accurate as written
                            </SudoButton>
                        )}
                    </>
                )}
                <SudoButton
                    type="submit"
                    isDisabled={!statement || statement === fact?.statement}
                >
                    Review answer
                </SudoButton>
            </div>
        </form>
    );
}

function DateAnswer({ role, propose }: { role: Experience; propose: (change: CareerChange) => void }) {
    const [start, setStart] = useState(role.start);
    const [current, setCurrent] = useState(role.end === "present");
    return (
        <form
            className="cp-editor"
            onSubmit={(e) => {
                e.preventDefault();
                const { id, ...fields } = role;
                const end = current ? "present" : formText(new FormData(e.currentTarget).get("end"));
                propose({ action: "editExperience", id, fields: { ...fields, start, end } });
            }}
        >
            <div className="cp-fields">
                <label>
                    Start month
                    <input
                        type="month"
                        min="1000-01"
                        max="9999-12"
                        value={start}
                        onChange={(e) => void setStart(e.target.value)}
                    />
                </label>
                <label>
                    End month
                    <input
                        name="end"
                        type="month"
                        min={start || "1000-01"}
                        max="9999-12"
                        disabled={current}
                        defaultValue={role.end === "present" ? "" : role.end}
                    />
                </label>
            </div>
            <label className="cp-check">
                <input
                    type="checkbox"
                    checked={current}
                    onChange={(e) => void setCurrent(e.target.checked)}
                />
                Current
            </label>
            <div className="cp-actions">
                <SudoButton type="submit">Review answer</SudoButton>
            </div>
        </form>
    );
}

export function Question({
    question,
    profile,
    confirm,
    busy,
    skip,
    reviewing,
}: {
    question: ProfileQuestion;
    profile: CareerProfile;
    confirm: (change: CareerChange) => void;
    busy: boolean;
    skip: () => void;
    reviewing: () => void;
}) {
    const [target, setTarget] = useState(question.target);
    const [proposal, setProposal] = useState<Proposal>();
    const [warning, setWarning] = useState("");
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        heading.current?.focus();
    }, [proposal]);
    const fact = profile.facts.find((f) => f.id === target);
    const role = profile.experiences.find((e) => e.id === (fact?.experienceId ?? target));
    const dates = question.kind === "timeline" || question.kind === "dates";
    function propose(change: CareerChange) {
        const parsed = updateSchema.safeParse({ revision: profile.revision, change });
        if (!parsed.success) {
            setWarning("Check the fields and date order, then try again.");
            return;
        }
        const next = answerFor(profile, parsed.data.change);
        if (next.before === next.after) {
            setWarning("Change a field or skip this question.");
            return;
        }
        setWarning("");
        reviewing();
        setProposal(next);
    }
    const getQuestionEditor = () => {
        if (dates && role) {
            return (
                <DateAnswer
                    key={target}
                    role={role}
                    propose={propose}
                />
            );
        }
        if (question.kind === "first") {
            return (
                <ExperienceEditor
                    entries={profile.experiences}
                    hasBullets={false}
                    save={propose}
                    busy={busy}
                    reviewAnswer
                />
            );
        }
        return (
            <BulletAnswer
                key={target}
                profile={profile}
                role={role!}
                fact={fact}
                propose={propose}
            />
        );
    };
    return (
        <div className="cp-editor">
            <h2
                tabIndex={-1}
                ref={heading}
            >
                {proposal ? "Review this update" : prompts[question.kind]}
            </h2>
            {proposal && (
                <>
                    {role && <p>{describe(role)}</p>}
                    {proposal.before && (
                        <div>
                            <strong>Current</strong>
                            <p>{proposal.before}</p>
                        </div>
                    )}
                    <div>
                        <strong>After confirmation</strong>
                        <p className="cp-answer">{proposal.after}</p>
                    </div>
                    <p>{proposal.note}</p>
                    <div className="cp-actions">
                        <SudoButton
                            type="button"
                            variant="ghost"
                            isDisabled={busy}
                            onClick={() => void setProposal(undefined)}
                        >
                            Back to answer
                        </SudoButton>
                        <SudoButton
                            type="button"
                            isDisabled={busy}
                            onClick={() => void confirm(proposal.change)}
                        >
                            <Check size={16} />
                            Confirm update
                        </SudoButton>
                    </div>
                </>
            )}
            <div hidden={!!proposal}>
                {question.other ? (
                    <fieldset className="cp-pair">
                        <legend>Choose the record to review, or skip if both are correct.</legend>
                        {[question.target, question.other].map((id) => {
                            const item = profile.facts.find((f) => f.id === id);
                            const owner = profile.experiences.find((e) => e.id === (item?.experienceId ?? id))!;
                            return (
                                <label
                                    key={id}
                                    className="cp-check"
                                >
                                    <input
                                        type="radio"
                                        name="record"
                                        checked={id === target}
                                        onChange={() => {
                                            setTarget(id);
                                            setWarning("");
                                        }}
                                    />
                                    <span>
                                        {describe(owner)}
                                        {item && (
                                            <small>
                                                {statuses[item.status]} · {item.statement}
                                            </small>
                                        )}
                                    </span>
                                </label>
                            );
                        })}
                    </fieldset>
                ) : (
                    role && <p className="cp-context">{describe(role)}</p>
                )}
                {warning && (
                    <p
                        role="alert"
                        className="cp-error"
                    >
                        {warning}
                    </p>
                )}
                {getQuestionEditor()}
                <button
                    className="cp-link"
                    type="button"
                    onClick={skip}
                >
                    Skip for now
                </button>
            </div>
        </div>
    );
}
