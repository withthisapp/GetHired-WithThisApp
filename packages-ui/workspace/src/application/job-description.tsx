/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Job Description
 */

import { useEffect, useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";
import type { AssistantPanelState } from "../applications.ts";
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
    job: AssistantPanelState["materials"];
    expired: AssistantPanelState["expired"];
    preparing: boolean;
    text: string;
}) {
    const jobId = job?.id ?? expired?.id;
    const [deleting, setDeleting] = useState(false);
    useEffect(() => void setDeleting(false), [jobId]);
    return (
        <>
            {expired && !preparing && <p>Materials unavailable. Review the saved description and analyze again.</p>}
            <details open={!job}>
                <summary>{job ? "Job description" : "Prepare application"}</summary>
                <p>
                    Review the description before sending it. Prepared materials and drafted answers are saved on this
                    device.
                </p>
                <button
                    type="button"
                    className="ga-link"
                    disabled={busy || loading}
                    onClick={() => void run({ action: "job" })}
                >
                    Use page text
                </button>
                <label htmlFor="ga-job">Job description</label>
                <textarea
                    id="ga-job"
                    rows={7}
                    maxLength={16000}
                    value={text}
                    disabled={busy}
                    placeholder="Paste a job description"
                    onChange={(e) => void update({ text: e.target.value })}
                />
                <p>
                    Analyze sends this text and confirmed experience to OpenAI in up to 4 requests. Matching saved jobs
                    are reused.
                </p>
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
                            onClick={() => void run({ action: "forget", jobId: jobId })}
                        >
                            Confirm deletion
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        className="ga-link"
                        disabled={busy}
                        onClick={() => void setDeleting(true)}
                    >
                        Delete job materials
                    </button>
                ))}
        </>
    );
}
