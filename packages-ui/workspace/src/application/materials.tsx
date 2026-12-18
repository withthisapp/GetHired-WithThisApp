/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Materials
 */

import type { Materials, Report } from "@get-hired/career-application";
import type { CareerAPI, Details } from "@get-hired/career-profile";
import { Proof, ResumeStats } from "@get-hired/ui-career/proof";
import { SudoButton } from "@sudoui-react/button/styled";
import { Copy } from "lucide-react";
import { useState } from "react";
import { Sources } from "./sources.tsx";

export default function Resume({ job, career, details, tailor }: { job: Materials; career: CareerAPI; details?: Details | null; tailor: (report: Report) => void }) {
    const [copied, setCopied] = useState("");
    const [preview, show] = useState(false);
    const { report, history } = job;
    const { selection, resume } = report;
    const design = selection.design;
    const work = history.filter(e => e.kind === "work").length;
    return <>
        <div className="ga-card ga-materials">
            <small>Resume · {design?.template} · {design?.paper}</small>
            <strong><ResumeStats career={career} version={selection} details={details} /></strong>
            <small>{selection.highlights.length} {selection.highlights.length === 1 ? "highlight" : "highlights"} · {job.skills.length} {job.skills.length === 1 ? "skill" : "skills"}</small>
            {!selection.highlights.length && <p>No matching highlights. Review your profile before using this draft.</p>}
            <div className="ga-row">
                <button type="button" className="ga-link" onClick={() => show(!preview)}>{preview ? "Hide preview" : "Preview"}</button>
                <button type="button" className="ga-link" onClick={() => tailor(report)}>Edit tailored resume</button>
            </div>
            {preview && <div className="ga-preview"><Proof career={career} version={selection} /></div>}
            <SudoButton type="button" size="small" onClick={async () => {
                const result = await career.renderResume(selection, "pdf").catch(() => ({ error: "Could not save PDF." }));
                setCopied("saved" in result ? "PDF saved." : "error" in result ? result.error : "");
            }}>Save PDF</SudoButton>
            {resume && <details><summary>Resume text</summary><div className="ga-copy">{resume}</div>
                <button type="button" className="ga-link" onClick={async () => {
                    try { await navigator.clipboard.writeText(resume); setCopied("Copied"); }
                    catch { setCopied("Select the text to copy it manually."); }
                }}><Copy size={14} />Copy draft</button>
            </details>}
            {copied && <small role="status">{copied}</small>}
        </div>
        <h3>Application history</h3>
        <p>{work} {work === 1 ? "job" : "jobs"} from your full profile. Review descriptions before filling.</p>
        {history.map((e, i) => <details className="ga-entry" key={i}>
            <summary>{e.organization || e.title} · {e.kind}</summary>
            <strong>{e.title}</strong><small>{[e.start, e.end].filter(Boolean).join(" – ")}</small>
            <p className="ga-copy">{e.description || "No description available."}</p>
        </details>)}
        {!!job.skills.length && <details><summary>Relevant skills</summary><p>{job.skills.join(", ")}</p></details>}
        {!!job.answers.length && <details><summary>Saved answers ({job.answers.length})</summary>
            {job.answers.map((answer, i) => <blockquote key={i}>{answer.question}<p>{answer.text}</p></blockquote>)}
        </details>}
        <h3>Requirements</h3>
        {report.requirements.map((r, i) => <div key={i} className="ga-card">
            <small>{r.required ? "Required" : "Preferred"} · {r.sources.length ? "Evidence found" : "Needs evidence"}</small>
            <strong>{r.text}</strong>
            {r.sources.length ? <Sources items={r.sources} /> : <p>{r.question || "Add a confirmed bullet if you have this experience."}</p>}
        </div>)}
    </>;
}
