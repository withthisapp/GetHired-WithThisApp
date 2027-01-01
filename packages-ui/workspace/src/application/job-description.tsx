/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Job Description
 */

import { useEffect, useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";
import type { ApplicationContext } from "../applications.ts";
import type { FormProps } from "./state.ts";

export function JobDescription({
    job,
    expired,
    preparing,
    text,
    update,
    run,
    busy,
    loading,
}: Pick<FormProps, "update" | "run" | "busy" | "loading"> & {
    job: ApplicationContext["materials"];
    expired: ApplicationContext["expired"];
    preparing: boolean;
    text: string;
}) {
    const jobId = job?.id ?? expired?.id;
    const [deleting, setDeleting] = useState(false);
    useEffect(() => void setDeleting(false), [jobId]);
    return (
        <>
            {expired && !preparing && <p>Analyze again to refresh the resume.</p>}
            <details open={!job}>
                <summary>{job ? "Job description" : "Prepare application"}</summary>
                <button
                    type="button"
                    className="ga-link"
                    disabled={busy || loading}
                    onClick={() => {
                        if (
                            !text.trim() ||
                            window.confirm("Replace this job description with the current page text?")
                        ) {
                            void run({ action: "job" });
                        }
                    }}
                >
                    Use page text
                </button>
                <textarea
                    aria-label="Job description"
                    rows={4}
                    maxLength={16000}
                    value={text}
                    disabled={busy}
                    placeholder="Paste a job description"
                    onChange={(e) => void update({ text: e.target.value })}
                />
                <p>OpenAI uses this description and confirmed experience. Up to 19 requests per document.</p>
                <SudoButton
                    type="button"
                    isDisabled={busy || preparing || loading || !text.trim()}
                    onClick={() =>
                        void run(
                            expired && text === expired.description
                                ? { action: "refresh", jobId: expired.id }
                                : { action: "analyze", text },
                        )
                    }
                >
                    Analyze job
                </SudoButton>
            </details>
            {jobId &&
                (deleting ? (
                    <div className="ga-row">
                        <p>
                            Delete materials for {job?.report.title || expired?.title || "this job"}, including letters,
                            learned writing preferences and job-only answers? Saved resumes and application history
                            remain.
                        </p>
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy}
                            onClick={() => void setDeleting(false)}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy}
                            onClick={() => void run({ action: "forget", jobId })}
                        >
                            Confirm deletion
                        </button>
                    </div>
                ) : (
                    <button type="button" className="ga-link" disabled={busy} onClick={() => void setDeleting(true)}>
                        Delete job materials
                    </button>
                ))}
        </>
    );
}
