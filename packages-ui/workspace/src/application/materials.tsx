/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Materials
 */

import type { FormProps } from "./state.ts";
import { LetterEditor } from "./letter.tsx";
import type { Materials, Report } from "@get-hired/career-application";
import type { CareerAPI, Details } from "@get-hired/career-profile";
import { Proof, ResumeStats } from "@get-hired/ui-career/proof";
import { SudoButton } from "@sudoui-react/button/styled";
import { Copy } from "lucide-react";
import { useState } from "react";
import { Sources } from "./sources.tsx";

export default function Resume({
    draft,
    update,
    job,
    career,
    details,
    tailor,
    run,
    busy,
}: {
    draft: FormProps["draft"];
    update: FormProps["update"];
    job: Materials;
    run: FormProps["run"];
    busy: boolean;
    career: CareerAPI;
    details?: Details | null | undefined;
    tailor: (report: Report) => void;
}) {
    const [copied, setCopied] = useState("");
    const [saving, setSaving] = useState(false);
    const [receipt, setReceipt] = useState<{ id: string; message: string }>();
    const [preview, show] = useState(false);
    const { report, history } = job;
    const { selection, resume } = report;
    const required = report.requirements.filter((r) => r.required);
    const design = selection.design;
    return (
        <>
            <div className="ga-card ga-materials">
                <small>
                    Resume · {design?.template} · {design?.paper}
                </small>
                <strong>
                    <ResumeStats career={career} version={selection} details={details} />
                </strong>
                <small>
                    {selection.highlights.length} {selection.highlights.length === 1 ? "highlight" : "highlights"} ·{" "}
                    {job.skills.length} {job.skills.length === 1 ? "skill" : "skills"}
                </small>
                {!!required.length && (
                    <small>
                        {required.some((r) => r.covered === null)
                            ? "Coverage needs review after edits"
                            : `${required.filter((r) => r.covered).length} / ${required.length} requirements covered`}
                    </small>
                )}
                <p>{report.strategy}</p>
                {!!report.claims.length && (
                    <details>
                        <summary>Review sources</summary>
                        {report.claims.map(({ wording, sources }) => (
                            <blockquote key={sources[0]!.id}>
                                <p>{wording}</p>
                                <Sources items={sources} />
                            </blockquote>
                        ))}
                    </details>
                )}
                {!selection.highlights.length && (
                    <p>No matching highlights. Review your profile before using this draft.</p>
                )}
                <div className="ga-row">
                    <button type="button" className="ga-link" onClick={() => void show(!preview)}>
                        {preview ? "Hide preview" : "Preview"}
                    </button>
                    <button type="button" className="ga-link" onClick={() => void tailor(report)}>
                        Edit tailored resume
                    </button>
                </div>
                {preview && (
                    <div className="ga-preview">
                        <Proof career={career} version={selection} />
                    </div>
                )}
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={saving || busy}
                    onClick={() => {
                        setSaving(true);
                        setCopied("");
                        void (async () => {
                            const result = await career
                                .renderResume(selection, "pdf")
                                .catch(() => ({ error: "Could not save PDF." }));
                            const getExportMessage = () => {
                                if ("saved" in result) {
                                    return "PDF saved.";
                                }
                                if ("error" in result) {
                                    return result.error;
                                }
                                return "";
                            };
                            setSaving(false);
                            setCopied(getExportMessage());
                        })().catch(reportError);
                    }}
                >
                    Save PDF
                </SudoButton>
                {resume && (
                    <details>
                        <summary>Resume text</summary>
                        <div className="ga-copy">{resume}</div>
                        <button
                            type="button"
                            className="ga-link"
                            onClick={() => {
                                void (async () => {
                                    try {
                                        await navigator.clipboard.writeText(resume);
                                        setCopied("Copied");
                                    } catch {
                                        setCopied("Select the text to copy it manually.");
                                    }
                                })().catch(reportError);
                            }}
                        >
                            <Copy size={14} />
                            Copy draft
                        </button>
                    </details>
                )}
                {copied && <small role="status">{copied}</small>}
            </div>
            <div className="ga-card">
                <strong>Cover letter</strong>
                {job.letter ? (
                    <LetterEditor
                        draft={draft}
                        update={update}
                        key={job.letter.id}
                        jobId={job.id}
                        letter={job.letter}
                        run={run}
                        busy={busy}
                    />
                ) : (
                    <SudoButton
                        type="button"
                        size="small"
                        isDisabled={busy}
                        onClick={() => void run({ action: "composeLetter", jobId: job.id })}
                    >
                        Draft cover letter
                    </SudoButton>
                )}
                {!!job.styles.length && (
                    <details>
                        <summary>Writing preferences</summary>
                        {job.styles.map((style) => (
                            <blockquote key={style.id}>
                                <small>
                                    {style.kind === "letter" ? "Cover letter" : "Resume"} · {style.scope}
                                </small>
                                <p>{style.instruction}</p>
                                <button
                                    type="button"
                                    className="ga-link"
                                    disabled={busy}
                                    onClick={() =>
                                        void run({ action: "forgetStyle", jobId: job.id, version: style.id })
                                    }
                                >
                                    Forget preference
                                </button>
                            </blockquote>
                        ))}
                    </details>
                )}
                {job.revisions?.some((r) => r.id !== job.letter?.id) && (
                    <details>
                        <summary>Earlier letters</summary>
                        {job.revisions
                            .filter((r) => r.id !== job.letter?.id)
                            .map((r) => (
                                <details key={r.id}>
                                    <summary>
                                        {r.author === "user" ? "Your edit" : "Sol"} · v{r.version} ·{" "}
                                        {new Date(r.created).toLocaleString()}
                                    </summary>
                                    <div className="ga-copy">{r.text}</div>
                                    <button
                                        type="button"
                                        className="ga-link"
                                        disabled={busy}
                                        onClick={() =>
                                            void navigator.clipboard
                                                .writeText(r.text)
                                                .then(() => void setReceipt({ id: r.id, message: "Letter copied." }))
                                                .catch(
                                                    () =>
                                                        void setReceipt({
                                                            id: r.id,
                                                            message: "Select the letter text to copy.",
                                                        }),
                                                )
                                        }
                                    >
                                        Copy this letter
                                    </button>
                                    {receipt?.id === r.id && <small role="status">{receipt.message}</small>}
                                    {job.letter && r.text.length <= job.letter.target.limit && (
                                        <button
                                            type="button"
                                            className="ga-link"
                                            disabled={busy}
                                            onClick={() =>
                                                void run({
                                                    action: "editLetter",
                                                    jobId: job.id,
                                                    expected: job.letter!.id,
                                                    text: r.text,
                                                })
                                            }
                                        >
                                            Restore as new edit
                                        </button>
                                    )}
                                </details>
                            ))}
                    </details>
                )}
            </div>
            {!!history.length && (
                <details>
                    <summary>Profile history ({history.length})</summary>
                    {history.map((e, i) => (
                        <details className="ga-entry" key={i}>
                            <summary>{[e.title, e.organization, e.start, e.kind].filter(Boolean).join(" · ")}</summary>
                            <strong>{e.title}</strong>
                            <small>{[e.start, e.end].filter(Boolean).join(" – ")}</small>
                            <p className="ga-copy">{e.description || "No description available."}</p>
                        </details>
                    ))}
                </details>
            )}
            {!!job.skills.length && (
                <details>
                    <summary>Relevant skills</summary>
                    <p>{job.skills.join(", ")}</p>
                </details>
            )}
            {!!job.answers.length && (
                <details>
                    <summary>Saved answers ({job.answers.length})</summary>
                    {job.answers.map((answer, i) => (
                        <blockquote key={i}>
                            {answer.question}
                            <p>{answer.text}</p>
                        </blockquote>
                    ))}
                </details>
            )}
            <details>
                <summary>Requirements ({report.requirements.length})</summary>
                {report.requirements.map((r, i) => {
                    const getEvidenceLabel = () => {
                        if (r.support === "partial") {
                            return "Partial evidence";
                        }
                        if (r.covered === null && r.sources.length) {
                            return "Profile evidence · coverage needs review";
                        }
                        if (r.covered) {
                            return "In resume";
                        }
                        if (r.sources.length) {
                            return "Profile evidence · incomplete in resume";
                        }
                        return "Needs evidence";
                    };
                    return (
                        <div key={i} className="ga-card">
                            <small>
                                {r.required ? "Required" : "Preferred"} · {getEvidenceLabel()}
                            </small>
                            <strong>{r.text}</strong>
                            {!!r.sources.length && <Sources items={r.sources} />}
                            {r.support !== "direct" && (
                                <p>{r.question || "Add a confirmed bullet if you have this experience."}</p>
                            )}
                        </div>
                    );
                })}
            </details>
        </>
    );
}
