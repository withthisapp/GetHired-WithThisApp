/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Import
 */

import type { CareerAPI, CareerProfile } from "@get-hired/career-profile";
import { documentLimit, type ResumeDocument, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FileUp, HardDrive, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readResume } from "./document.ts";
import { FolderDiscovery } from "./folder.tsx";
import { ProfileReview } from "./review.tsx";

export default function ResumeImport({ career, close, finish, initialFolder }: {
    initialFolder: boolean;
    career: CareerAPI; close: () => void; finish: (profile: CareerProfile) => void;
}) {
    const [folder, setFolder] = useState(initialFolder);
    const [doc, setDoc] = useState<ResumeDocument>();
    const [review, setReview] = useState<Review | null>();
    const [consent, setConsent] = useState(false);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const top = useRef<HTMLDivElement>(null);
    const size = doc?.pages.join("").length ?? 0;
    const limit = doc ? documentLimit(doc.file) : 0;
    const valid = doc && size <= limit && !!doc.pages.join("").trim();

    async function reload() {
        setReview(undefined);
        setError("");
        const result = await career.pendingImport().catch(() => null);
        if (result?.ok) setReview(result.review);
        else setError("Could not load saved suggestions.");
    }
    useEffect(() => { void reload(); }, [career]);
    useEffect(() => {
        top.current?.scrollIntoView({ block: "start" });
        top.current?.querySelector("h1")?.focus({ preventScroll: true });
    }, [review, folder]);

    async function choose(file: File) {
        setDoc(undefined);
        setConsent(false);
        setError("");
        setBusy("Reading file on this device…");
        try { setDoc(await readResume(file)); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not read the file."); }
        finally { setBusy(""); }
    }
    async function prepare(ai: boolean) {
        if (!doc || !valid || busy || (ai && !consent)) return;
        setBusy(ai ? "Extracting with OpenAI…" : "Preparing local review…");
        setConsent(false);
        setError("");
        try {
            const result = await career.importResume(doc, ai ? "send-preview-to-openai" : "local");
            if (!result.ok) { setError(result.message); return; }
            setDoc(undefined);
            setReview(result.review);
        } catch { setError("Could not prepare suggestions. Try again."); }
        finally { setBusy(""); }
    }

    if (folder && review !== undefined) return <div ref={top}>
        <FolderDiscovery career={career} previous={review} close={() => review ? setFolder(false) : close()}
            done={next => { setReview(next); setFolder(false); }} />
    </div>;
    return <div ref={top}>{review ? <ProfileReview review={review} career={career} close={close}
        addFolder={() => setFolder(true)} finish={finish} reload={reload} /> :
        <article className="cp cp-import">
            <div className="cp-row cp-heading">
                <div><h1 tabIndex={-1}>Import resume</h1><p>Preview the text, then review suggested changes.</p></div>
                <SudoButton type="button" variant="outline" isDisabled={!!busy} onClick={close}>Back to profile</SudoButton>
            </div>
            {review === undefined ? error ? <div role="alert" className="cp-alert">{error}
                <button type="button" onClick={reload}>Retry</button></div> : <p role="status">Checking for a saved review…</p> :
                <section className="cp-panel cp-editor">
                    <label className="cp-file">
                        <FileUp size={26} aria-hidden="true" />Choose a resume
                        <small>PDF, DOCX, Markdown, TXT, JSON or YAML · Up to 10 MB and 20 PDF pages</small>
                        <input type="file" accept=".pdf,.docx,.md,.markdown,.txt,.json,.yaml,.yml" disabled={!!busy}
                            onChange={e => {
                                const file = e.currentTarget.files?.[0];
                                e.currentTarget.value = "";
                                if (file) void choose(file);
                            }} />
                    </label>
                    {doc && <>
                        <div><h2>{doc.file}</h2>
                            <p>Check the text and remove anything private. Edits affect only this import.</p></div>
                        {doc.pages.map((text, i) => <label key={i}>
                            {doc.pages.length > 1 ? "Page " + (i + 1) : "Resume text"}
                            <textarea aria-label={doc.pages.length > 1 ? "Page " + (i + 1) : "Resume text"} rows={10} value={text} disabled={!!busy} spellCheck={false} onChange={e => {
                                const pages = [...doc.pages];
                                pages[i] = e.currentTarget.value;
                                setDoc({ ...doc, pages });
                                setConsent(false);
                            }} />
                        </label>)}
                        <small className={valid ? undefined : "cp-error"}>{size.toLocaleString()} / {limit.toLocaleString()} characters</small>
                        <div className="cp-method">
                            <h2><HardDrive size={18} />On this device</h2>
                            <p>Recognizes JSON Resume fields in JSON or YAML, labeled contacts, “Role | Organization | YYYY-MM – YYYY-MM”, bullet lists and “Skills” lines.
                                No API key needed.</p>
                            <SudoButton type="button" variant="outline" isDisabled={!valid || !!busy} onClick={() => prepare(false)}>
                                Review locally</SudoButton>
                        </div>
                        <div className="cp-method">
                            <h2><Sparkles size={18} />AI extraction</h2>
                            <p>GPT-6.2 Sol can interpret varied layouts. One request uses your OpenAI key and may incur charges.
                                Only the preview text and page numbers are sent. The file, filename and saved profile stay here.</p>
                            <label className="cp-check"><input type="checkbox" checked={consent} disabled={!!busy}
                                onChange={e => setConsent(e.target.checked)} />
                                I agree to send all preview text, including any contact details, to OpenAI.</label>
                            <SudoButton type="button" isDisabled={!valid || !consent || !!busy} onClick={() => prepare(true)}>
                                Send to OpenAI for review</SudoButton>
                        </div>
                    </>}
                    {error && <div className="cp-alert" role="alert">{error}</div>}
                    {busy && <div className="cp-row"><p role="status">{busy}</p>
                        {busy.includes("OpenAI") && <SudoButton type="button" variant="outline"
                            onClick={career.cancelImport}>Cancel request</SudoButton>}</div>}
                </section>}
        </article>}</div>;
}
