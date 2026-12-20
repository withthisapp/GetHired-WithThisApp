/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Suggestions
 */

import type { CareerAPI, CareerProfile, Details } from "@get-hired/career-profile";
import {
    classic,
    sectionNames,
    combinedHeading,
    visibleSections,
    withTemplate,
    type FitSuggestions,
    type ResumeVersion,
} from "@get-hired/career-profile/resume";
import { usage } from "@get-hired/career-profile/layout";
import { SudoButton } from "@sudoui-react/button/styled";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Plan } from "@get-hired/career-profile/resume";
import { useProof } from "./measurement.ts";

function applyChoices(v: ResumeVersion, profile: CareerProfile, result: FitSuggestions, choices: string[]) {
    const highlights = [...v.highlights];
    const rewrites = (v.rewrites ?? []).filter((edit) => !choices.includes(edit.id));
    for (const { id, text } of result.edits) {
        if (!choices.includes(id)) {
            continue;
        }
        if (text === null) {
            highlights.splice(highlights.indexOf(id), 1);
        } else {
            const confirmedAt = profile.facts.find((f) => f.id === id)?.confirmedAt;
            if (confirmedAt) {
                rewrites.push({ id, text, confirmedAt });
            }
        }
    }
    const current = v.design ?? classic;
    const design = choices.includes("template") ? withTemplate(current, result.template) : { ...current };
    if (choices.includes("order")) {
        design.order = result.order;
    }
    return { ...v, highlights, rewrites, design };
}

export function Suggestions({
    career,
    version,
    profile,
    plan,
    details,
    locked,
    change,
}: {
    career: Pick<CareerAPI, "renderResume" | "suggestFit" | "cancelFit">;
    version: ResumeVersion;
    profile: CareerProfile;
    plan: Plan;
    details: Details;
    locked: boolean;
    change: (patch: Partial<ResumeVersion>) => void;
}) {
    const [job, setJob] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<FitSuggestions>();
    const [choices, setChoices] = useState<string[]>([]);
    const pending = useRef(false);
    const design = version.design ?? classic;
    const stats = usage(plan, version.pages);
    const points = plan.highlights;
    useEffect(
        () => () => {
            if (pending.current) {
                career.cancelFit();
            }
            pending.current = false;
        },
        [career],
    );
    const cancelled = () => !pending.current;
    async function request() {
        if (pending.current) {
            return;
        }
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            const response = await career.suggestFit({ version, points, job, usage: stats.pages });
            if (cancelled()) {
                return;
            }
            if ("error" in response) {
                setError(response.error);
            } else {
                setResult(response);
            }
        } catch {
            setError("Could not get suggestions. Try again.");
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }
    const draft = useMemo(
        () => (result && choices.length ? applyChoices(version, profile, result, choices) : undefined),
        [version, profile, result, choices],
    );
    const { plan: next } = useProof(career, draft, details);
    const after = next && usage(next, version.pages).percent;
    function option(id: string, label: string) {
        return (
            <label className="rv-option">
                <input
                    type="checkbox"
                    checked={choices.includes(id)}
                    onChange={(e) =>
                        void setChoices(e.target.checked ? [...choices, id] : choices.filter((k) => k !== id))
                    }
                />
                {label}
            </label>
        );
    }
    const template = result && result.template !== design.template;
    const order = result && visibleSections(result.order, version.compactSkills);
    const changedOrder = order && order.join() !== visibleSections(design.order, version.compactSkills).join();
    const getFitStatus = () => {
        if (draft) {
            if (after === undefined) {
                return "Unavailable";
            }
            return after + "%";
        }
        return "—";
    };
    return (
        <div className="rv-suggest">
            <h2>Resume suggestions</h2>
            {!result ? (
                <>
                    <p>
                        Review the highlights below. OpenAI receives their full text, stars, section types and measured
                        heights, page usage, paper size, page limit, template, section order and any job description you
                        add. Contact fields and source files are excluded.
                    </p>
                    <details>
                        <summary>Review {points.length} highlights</summary>
                        <ol>
                            {points.map((p) => (
                                <li key={p.id}>{p.text}</li>
                            ))}
                        </ol>
                    </details>
                    <div className="cp-editor">
                        <label>
                            Job description (optional)
                            <textarea
                                rows={4}
                                maxLength={12000}
                                value={job}
                                disabled={busy}
                                onChange={(e) => void setJob(e.target.value)}
                            />
                        </label>
                    </div>
                    {error && <p role="alert">{error}</p>}
                    <SudoButton
                        type="button"
                        isDisabled={busy}
                        onClick={() => void request()}
                    >
                        {busy ? "Reviewing…" : "Send to OpenAI"}
                    </SudoButton>
                    <small>Uses your API key. Charges may apply. Return to live preview to cancel.</small>
                </>
            ) : (
                <>
                    <p>
                        Check each change for accuracy. Applying changes updates this draft only. Your profile stays
                        unchanged.
                    </p>
                    {template &&
                        option(
                            "template",
                            "Use " + result.template + " with its default font, size, spacing and margins",
                        )}
                    {changedOrder &&
                        option(
                            "order",
                            "Reorder sections · " +
                                order
                                    .map((s) =>
                                        version.compactSkills && s === "skills" ? combinedHeading : sectionNames[s],
                                    )
                                    .join(" → "),
                        )}
                    {result.edits.map(({ id, text, reason }) => (
                        <div
                            className="rv-edit"
                            key={id}
                        >
                            {option(id, text === null ? "Omit highlight" : "Shorten highlight")}
                            <p>{points.find((p) => p.id === id)?.text}</p>
                            {text && (
                                <p>
                                    <strong>{text}</strong>
                                </p>
                            )}
                            <small>{reason}</small>
                        </div>
                    ))}
                    {!template && !changedOrder && !result.edits.length ? (
                        <p>No changes suggested.</p>
                    ) : (
                        <div className="rv-apply">
                            <span role="status">
                                Before {stats.percent}% · After {getFitStatus()}
                            </span>
                            <SudoButton
                                type="button"
                                isDisabled={locked || !draft || after === undefined}
                                onClick={() => draft && void change(draft)}
                            >
                                Apply selected
                            </SudoButton>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
