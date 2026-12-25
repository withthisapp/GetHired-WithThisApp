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
    job,
    career,
    details,
    tailor,
    run,
    busy,
}: {
    job: Materials;
    run: FormProps["run"];
    busy: boolean;
    career: CareerAPI;
    details?: Details | null | undefined;
    tailor: (report: Report) => void;
}) {
    const [copied, setCopied] = useState("");
    const [preview, show] = useState(false);
    const { report, history } = job;
    const { selection, resume } = report;
    const selected = new Set(selection.highlights);
    const shown = (r: Report["requirements"][number]) => r.sources.some((s) => selected.has(s.id));
    const required = report.requirements.filter((r) => r.required);
    const design = selection.design;
    return (
        <>
            <div className="ga-card ga-materials">
                <small>
                    Resume · {design?.template} · {design?.paper}
                </small>
                <strong>
                    <ResumeStats
                        career={career}
                        version={selection}
                        details={details}
                    />
                </strong>
                <small>
                    {selection.highlights.length} {selection.highlights.length === 1 ? "highlight" : "highlights"} ·{" "}
                    {job.skills.length} {job.skills.length === 1 ? "skill" : "skills"}
                </small>
                {!!required.length && (
                    <small>
                        {required.filter((r) => r.support === "direct" && shown(r)).length} / {required.length}{" "}
                        requirements covered
                    </small>
                )}
                <p>{report.strategy}</p>
                {!!report.bullets.length && (
                    <details>
                        <summary>Review sources</summary>
                        {report.bullets.map((item) => (
                            <blockquote key={item.id}>
                                <strong>{item.organization || item.title}</strong>
                                <p>{item.statement}</p>
                                {selection.rewrites?.some((edit) => edit.id === item.id) && (
                                    <p>In resume · {selection.rewrites.find((edit) => edit.id === item.id)?.text}</p>
                                )}
                            </blockquote>
                        ))}
                    </details>
                )}
                {!selection.highlights.length && (
                    <p>No matching highlights. Review your profile before using this draft.</p>
                )}
                <div className="ga-row">
                    <button
                        type="button"
                        className="ga-link"
                        onClick={() => void show(!preview)}
                    >
                        {preview ? "Hide preview" : "Preview"}
                    </button>
                    <button
                        type="button"
                        className="ga-link"
                        onClick={() => void tailor(report)}
                    >
                        Edit tailored resume
                    </button>
                </div>
                {preview && (
                    <div className="ga-preview">
                        <Proof
                            career={career}
                            version={selection}
                        />
                    </div>
                )}
                <SudoButton
                    type="button"
                    size="small"
                    onClick={() => {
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
            </div>
            {!!history.length && (
                <details>
                    <summary>Profile history ({history.length})</summary>
                    {history.map((e, i) => (
                        <details
                            className="ga-entry"
                            key={i}
                        >
                            <summary>
                                {e.organization || e.title} · {e.kind}
                            </summary>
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
                        if (shown(r)) {
                            return "In resume";
                        }
                        if (r.sources.length) {
                            return "Evidence outside resume";
                        }
                        return "Needs evidence";
                    };
                    return (
                        <div
                            key={i}
                            className="ga-card"
                        >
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
