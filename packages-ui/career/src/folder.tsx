/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Folder
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { documentSchema, folderCharacters, folderLimit, reviewLimit, reviewSources, type ResumeDocument, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FolderSearch, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { scanFolder } from "./discovery.ts";

type Scan = Awaited<ReturnType<typeof scanFolder>>;

export function FolderDiscovery({ career, previous, close, done }: {
    career: CareerAPI; previous: Review | null; close: () => void; done: (result: Review) => void;
}) {
    const [scan, setScan] = useState<Scan>();
    const [selected, setSelected] = useState<number[]>([]);
    const [approved, setApproved] = useState<ResumeDocument[]>();
    const [sending, setSending] = useState(false);
    const [reading, setReading] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const scanning = useRef<AbortController | null>(null);
    const sources = previous ? reviewSources(previous.draft) : [];
    const limit = Math.min(folderLimit, reviewLimit - sources.length);
    const documents = selected.map(i => scan!.candidates[i].doc);
    const characters = documents.reduce((n, doc) => n + doc.pages.join("").length, 0);
    const valid = selected.length > 0 && selected.length <= limit && characters <= folderCharacters &&
        documents.every(doc => documentSchema.safeParse(doc).success);

    const consent = !!approved && approved.length === documents.length && approved.every((doc, i) => doc === documents[i]);

    useEffect(() => () => scanning.current?.abort(), []);

    function select(indices: number[]) {
        setApproved(undefined);
        setSelected(indices);
        setError("");
    }
    async function explore(files: File[]) {
        if (status) return;
        if (!files.length) {
            select([]);
            setScan(undefined);
            setError("No files in this folder. Choose a folder with career documents.");
            return;
        }
        select([]);
        setScan(undefined);
        const controller = new AbortController();
        scanning.current = controller;
        setReading(true);
        setStatus("Finding documents on this device…");
        try {
            setScan(await scanFolder(files, sources, career, controller.signal, setStatus));
        } catch {
            setError(controller.signal.aborted ? "Scan cancelled." : "Could not scan the folder. Try a smaller folder.");
        } finally {
            scanning.current = null;
            setReading(false);
            setStatus("");
        }
    }
    function suggest() {
        const indices: number[] = [];
        let size = 0;
        scan?.candidates.forEach(({ doc, score, reviewed }, i) => {
            const length = doc.pages.join("").length;
            if (!reviewed && score && indices.length < limit && size + length <= folderCharacters) {
                size += length;
                indices.push(i);
            }
        });
        select(indices);
    }
    async function prepare(ai: boolean) {
        if (!valid || status || (ai && !consent)) return;
        setApproved(undefined);
        setSending(ai);
        setError("");
        setStatus(ai ? "Discovery Agent is reviewing the selected documents…" : "Preparing local suggestions…");
        try {
            const result = await career.exploreFolder({ previous: previous?.draft.id ?? null, documents },
                ai ? "send-selected-previews-to-openai" : "local");
            if (result.ok && result.review) done(result.review);
            else setError(result.ok ? "No suggestions found." : result.message);
        } catch { setError("Could not prepare suggestions. Please try again."); }
        finally { setSending(false); setStatus(""); }
    }

    return <article className="cp cp-import">
        <div className="cp-row cp-heading">
            <div><h1 tabIndex={-1}>Explore folder</h1><p>Discover career evidence across documents.</p></div>
            <SudoButton type="button" variant="outline" isDisabled={!!status} onClick={close}>
                {previous ? "Back to review" : "Back to profile"}</SudoButton>
        </div>
        <section className="cp-panel cp-editor">
            {previous && <p>New suggestions will join your saved review of {sources.length} documents.</p>}
            {limit === 0 ? <p role="status">This review is full. Finish it before adding more files.</p> : <>
                <label className="cp-file">
                    <FolderSearch size={26} aria-hidden="true"/>Choose a folder
                    <small>Local scan · PDF, DOCX, Markdown and TXT · Includes subfolders</small>
                    <input type="file" ref={input => { if (input) input.webkitdirectory = true; }} multiple disabled={!!status} onChange={event => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = "";
                        void explore(files);
                    }}/>
                </label>
                <p>Checks up to 32 matching documents and 40 MB, prioritizing career-related names.
                    Hidden and generated folders are skipped. No files are changed.</p>
            </>}
            {status && !sending && <div className="cp-row">
                <p role="status">{status}</p>
                {reading && <SudoButton type="button" variant="outline"
                    onClick={() => scanning.current?.abort()}>Cancel scan</SudoButton>}
            </div>}
            {scan && <>
                <div><h2>{scan.candidates.length} documents available</h2>
                    <p>Choose up to {limit} files. Expand each preview to check or edit the text.
                        Previously imported documents can be selected again.</p>
                    {scan.remaining > 0 && <p className="cp-conflict">{scan.remaining} files beyond the scan limit. Choose a smaller folder to include them.</p>}
                    {!!scan.skipped.length && <details><summary>{scan.skipped.length} skipped files</summary>
                        {scan.skipped.map(line => <p key={line}>{line}</p>)}</details>}
                </div>
                {!!scan.candidates.length && <>
                    <div className="cp-row cp-select">
                        <span role="status">{selected.length} selected · {characters.toLocaleString()} / {folderCharacters.toLocaleString()} characters</span>
                        <button type="button" disabled={!!status} className="cp-link" onClick={suggest}>Select suggested</button>
                        <button type="button" disabled={!!status} className="cp-link" onClick={() => select([])}>Clear</button>
                    </div>
                    <fieldset className="cp-documents" disabled={!!status}>
                        <legend>Document previews</legend>
                        {scan.candidates.map(({ doc, hash, score, reviewed }, i) => <div key={hash}>
                            <label className="cp-check">
                                <input type="checkbox" checked={selected.includes(i)}
                                    onChange={e => select(e.target.checked ? [...selected, i] : selected.filter(n => n !== i))}/>
                                {doc.file}
                                <small>{reviewed ? "Previously imported" : score ? "Suggested" : "Other"}</small>
                            </label>
                            <details>
                                <summary>Preview · {doc.pages.join("").length.toLocaleString()} characters</summary>
                                {doc.pages.map((page, n) => <label key={n}>Page {n + 1}
                                    <textarea rows={7} value={page} spellCheck={false} onChange={e => {
                                        const pages = [...doc.pages];
                                        pages[n] = e.target.value;
                                        const candidates = [...scan.candidates];
                                        candidates[i] = { ...candidates[i], doc: { ...doc, pages }, reviewed: false };
                                        setScan({ ...scan, candidates });
                                        select(selected);
                                    }}/>
                                </label>)}
                            </details>
                        </div>)}
                    </fieldset>
                    {!!selected.length && !valid && <p role="alert" className="cp-error">
                        Check the selection limit, nonempty text and 40,000 characters per document.</p>}
                    <div className="cp-method">
                        <h2>On this device</h2>
                        <p>Extract labeled contacts, structured experience, bullets and skills without an API key.</p>
                        <SudoButton type="button" variant="outline" isDisabled={!valid || !!status} onClick={() => prepare(false)}>
                            Review locally</SudoButton>
                    </div>
                    <div className="cp-method cp-discovery">
                        <h2><Sparkles size={18} aria-hidden="true"/>Discovery Agent</h2>
                        <p>Let GPT-6.2 Sol search the selected previews and propose changes for review.
                            Up to three requests may be charged to your OpenAI account.</p>
                        {documents.length > 0 && <div className="cp-batch">
                            <strong>Selected for this batch · {characters.toLocaleString()} characters</strong>
                            <ul>{documents.map(doc => <li key={doc.file}>{doc.file}</li>)}</ul>
                        </div>}
                        <p>OpenAI can receive all selected text, including personal information, with document and page numbers.
                            Original files, filenames, paths, unselected previews and saved profile data stay on this device.</p>
                        <label className="cp-check">
                            <input type="checkbox" checked={consent} disabled={!valid || !!status}
                                onChange={e => setApproved(e.target.checked ? documents : undefined)}/>
                            I agree to send the selected preview text to OpenAI for this batch.
                        </label>
                        {sending ? <div className="cp-row">
                            <p role="status">{status}</p>
                            <SudoButton type="button" variant="outline" onClick={career.cancelImport}>Cancel discovery</SudoButton>
                        </div> : <SudoButton type="button" isDisabled={!valid || !consent || !!status} onClick={() => prepare(true)}>
                            Send to OpenAI{documents.length > 0 && " (" + documents.length + ")"}</SudoButton>}
                    </div>
                </>}
            </>}
            {error && <div className="cp-alert" role="alert">{error}</div>}
        </section>
    </article>;
}
