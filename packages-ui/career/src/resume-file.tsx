/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Resume File
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { documentLimit, type ResumeDocument, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FileUp, HardDrive, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { readResume } from "./document.ts";

export function ImportPanel({
    close,
    busy = false,
    children,
}: {
    close: () => void;
    busy?: boolean;
    children: ReactNode;
}) {
    return (
        <article className="cp cp-import">
            <div className="cp-row cp-heading">
                <div>
                    <h1 tabIndex={-1}>Import resume</h1>
                    <p>Preview the text, then review suggested changes.</p>
                </div>
                <SudoButton
                    type="button"
                    variant="outline"
                    isDisabled={busy}
                    onClick={close}
                >
                    Back to profile
                </SudoButton>
            </div>
            {children}
        </article>
    );
}

const progress = {
    reading: "Reading file on this device…",
    local: "Preparing local review…",
    "send-preview-to-openai": "Extracting with OpenAI…",
};
type Mode = Parameters<CareerAPI["importResume"]>[1];

export function ResumeFile({
    career,
    done,
    close,
}: {
    career: Pick<CareerAPI, "importResume" | "cancelImport">;
    done: (review: Review | null) => void;
    close: () => void;
}) {
    const [doc, setDoc] = useState<ResumeDocument>();
    const [consent, setConsent] = useState(false);
    const [phase, setPhase] = useState<keyof typeof progress>();
    const busy = phase !== undefined;
    const [error, setError] = useState("");
    const size = doc?.pages.join("").length ?? 0;
    const limit = doc ? documentLimit(doc.file) : 0;
    const valid = doc && size <= limit && !!doc.pages.join("").trim();
    async function choose(file: File) {
        setDoc(undefined);
        setConsent(false);
        setError("");
        setPhase("reading");
        try {
            setDoc(await readResume(file));
        } catch (e) {
            setError(e instanceof Error ? e.message : "Could not read the file.");
        } finally {
            setPhase(undefined);
        }
    }
    async function prepare(mode: Mode) {
        if (!doc || !valid || busy || (mode === "send-preview-to-openai" && !consent)) {
            return;
        }
        setPhase(mode);
        setConsent(false);
        setError("");
        try {
            const result = await career.importResume(doc, mode);
            if (!result.ok) {
                setError(result.message);
                return;
            }
            setDoc(undefined);
            done(result.review);
        } catch {
            setError("Could not prepare suggestions. Try again.");
        } finally {
            setPhase(undefined);
        }
    }

    return (
        <ImportPanel
            close={close}
            busy={busy}
        >
            <section className="cp-panel cp-editor">
                <label className="cp-file">
                    <FileUp
                        size={26}
                        aria-hidden="true"
                    />
                    Choose a resume
                    <small>PDF, DOCX, Markdown, TXT, JSON or YAML · Up to 10 MB and 20 PDF pages</small>
                    <input
                        type="file"
                        accept=".pdf,.docx,.md,.markdown,.txt,.json,.yaml,.yml"
                        disabled={busy}
                        onChange={(e) => {
                            const file = e.currentTarget.files?.[0];
                            e.currentTarget.value = "";
                            if (file) {
                                void choose(file);
                            }
                        }}
                    />
                </label>
                {doc && (
                    <>
                        <div>
                            <h2>{doc.file}</h2>
                            <p>Check the text and remove anything private. Edits affect only this import.</p>
                        </div>
                        {doc.pages.map((text, i) => (
                            <label key={i}>
                                {doc.pages.length > 1 ? "Page " + (i + 1) : "Resume text"}
                                <textarea
                                    aria-label={doc.pages.length > 1 ? "Page " + (i + 1) : "Resume text"}
                                    rows={10}
                                    value={text}
                                    disabled={busy}
                                    spellCheck={false}
                                    onChange={(e) => {
                                        setDoc({ ...doc, pages: doc.pages.with(i, e.currentTarget.value) });
                                        setConsent(false);
                                    }}
                                />
                            </label>
                        ))}
                        <small className={valid ? undefined : "cp-error"}>
                            {size.toLocaleString()} / {limit.toLocaleString()} characters
                        </small>
                        <div className="cp-method">
                            <h2>
                                <HardDrive size={18} />
                                On this device
                            </h2>
                            <p>
                                Recognizes JSON Resume fields in JSON or YAML, labeled contacts, “Role | Organization |
                                YYYY-MM – YYYY-MM”, bullet lists and “Skills” lines. No API key needed.
                            </p>
                            <SudoButton
                                type="button"
                                variant="outline"
                                isDisabled={!valid || busy}
                                onClick={() => void prepare("local")}
                            >
                                Review locally
                            </SudoButton>
                        </div>
                        <div className="cp-method">
                            <h2>
                                <Sparkles size={18} />
                                AI extraction
                            </h2>
                            <p>
                                GPT-6.2 Sol can interpret varied layouts. One request uses your OpenAI key and may incur
                                charges. Only the preview text and page numbers are sent. The file, filename and saved
                                profile stay here.
                            </p>
                            <label className="cp-check">
                                <input
                                    type="checkbox"
                                    checked={consent}
                                    disabled={busy}
                                    onChange={(e) => void setConsent(e.target.checked)}
                                />
                                I agree to send all preview text, including any contact details, to OpenAI.
                            </label>
                            <SudoButton
                                type="button"
                                isDisabled={!valid || !consent || busy}
                                onClick={() => void prepare("send-preview-to-openai")}
                            >
                                Send to OpenAI for review
                            </SudoButton>
                        </div>
                    </>
                )}
                {error && (
                    <div
                        className="cp-alert"
                        role="alert"
                    >
                        {error}
                    </div>
                )}
                {busy && (
                    <div className="cp-row">
                        <p role="status">{progress[phase]}</p>
                        {phase === "send-preview-to-openai" && (
                            <SudoButton
                                type="button"
                                variant="outline"
                                onClick={career.cancelImport}
                            >
                                Cancel request
                            </SudoButton>
                        )}
                    </div>
                )}
            </section>
        </ImportPanel>
    );
}
