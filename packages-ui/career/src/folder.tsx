/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Folder
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { documentSchema, folderCharacters, folderLimit, reviewLimit, reviewSources, type FolderGrant, type ResumeDocument, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FolderSearch, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { extractBatch, scanFolder } from "./discovery.ts";

type Scan = Awaited<ReturnType<typeof scanFolder>>;

export function FolderDiscovery({ career, previous, close, done }: {
    career: CareerAPI; previous: Review | null; close: () => void; done: (result: Review) => void;
}) {
    const [scan, setScan] = useState<Scan>();
    const [selected, setSelected] = useState<number[]>([]);
    const [grant, setGrant] = useState<FolderGrant>();
    const [includeBuild, setIncludeBuild] = useState(false);
    const [running, setRunning] = useState(false);
    const [activity, setActivity] = useState<string[]>([]);
    const [offline, setOffline] = useState(true);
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

    useEffect(() => {
        let active = true;
        const unsubscribe = career.onDiscovery(update => {
            if (update.kind === "activity") {
                setActivity(previous => [...previous.slice(-11), update.message]);
                setStatus(update.message);
                return;
            }
            const controller = scanning.current;
            if (!controller || controller.signal.aborted) return;
            setStatus("Extracting document text…");
            void extractBatch(update.files, controller.signal).then(async documents => {
                if (!active || controller.signal.aborted) return;
                const accepted = await career.answerDiscovery({ ticket: update.ticket, documents });
                if (!accepted) throw new Error();
            }).catch(() => {
                if (active && !controller.signal.aborted) career.cancelImport();
            });
        });
        return () => {
            active = false;
            unsubscribe();
            scanning.current?.abort();
            career.cancelImport();
        };
    }, [career]);

    async function choose() {
        setGrant(undefined);
        setError("");
        setIncludeBuild(false);
        setActivity([]);
        setStatus("Choosing folder…");
        try { setGrant(await career.chooseFolder() ?? undefined); }
        catch { setError("Could not open the folder. Choose another folder."); }
        finally { setStatus(""); }
    }
    async function start() {
        if (!grant || status || running) return;
        scanning.current = new AbortController();
        setRunning(true);
        setError("");
        setStatus("Discovery Agent is planning its first step…");
        try {
            const result = await career.startDiscovery(grant.token, previous?.draft.id ?? null, "share-relative-names-and-document-text", includeBuild);
            if (result.ok && result.review) done(result.review);
            else setError(result.ok ? "No suggestions found." : result.message);
        } catch { setError("Could not complete discovery. Try again."); }
        finally {
            scanning.current?.abort();
            scanning.current = null;
            setRunning(false);
            setGrant(undefined);
            setStatus("");
        }
    }

    function select(indices: number[]) {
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
            const result = await scanFolder(files, sources, career, controller.signal, setStatus, includeBuild);
            controller.signal.throwIfAborted();
            setReading(false);
            const indices = suggested(result);
            if (indices.length && await prepareLocal(indices.map(i => result.candidates[i].doc))) return;
            if (!indices.length) setError("No new career documents found. Choose another folder or review files manually.");
            setScan(result);
            setSelected(indices);
        } catch {
            setError(controller.signal.aborted ? "Scan cancelled." : "Could not scan the folder. Try a smaller folder.");
        } finally {
            scanning.current = null;
            setReading(false);
            setStatus("");
        }
    }
    function suggested(result: Scan) {
        const indices: number[] = [];
        let size = 0;
        result.candidates.forEach(({ doc, score, reviewed }, i) => {
            const length = doc.pages.join("").length;
            if (!reviewed && score && indices.length < limit && size + length <= folderCharacters) {
                size += length;
                indices.push(i);
            }
        });
        return indices;
    }
    async function prepareLocal(documents: ResumeDocument[]) {
        setError("");
        setStatus("Preparing local suggestions…");
        try {
            const result = await career.reviewLocalFolder({ previous: previous?.draft.id ?? null, documents });
            if (result.ok && result.review) {
                done(result.review);
                return true;
            }
            setError(result.ok ? "No suggestions found." : result.message);
        } catch { setError("Could not prepare suggestions. Please try again."); }
        finally { setStatus(""); }
    }

    const buildOption = <label className="cp-check">
        <input type="checkbox" disabled={!!status} checked={includeBuild} onChange={event => {
            setIncludeBuild(event.target.checked);
            select([]);
            setScan(undefined);
        }} />
        Include build folders (dist, build, out and target)
    </label>;

    return <article className="cp cp-import">
        <div className="cp-row cp-heading">
            <div><h1 tabIndex={-1}>Explore folder</h1><p>Review suggested changes before adding them to your profile.</p></div>
            <SudoButton type="button" variant="outline" isDisabled={!!status || running} onClick={close}>
                {previous ? "Back to review" : "Back to profile"}</SudoButton>
        </div>
        <section className="cp-panel cp-editor">
            {previous && <p>New suggestions will join your saved review of {sources.length} documents.</p>}
            {!!limit && !offline && <>
                <div>
                    <h2 className="cp-explore-title"><Sparkles size={17} aria-hidden="true" />Explore with OpenAI</h2>
                    <p>{running ? grant?.name : "The agent searches subfolders and reads relevant PDF, DOCX, Markdown, TXT, JSON and YAML files automatically."}</p>
                </div>
                {!running ? <>
                    <div className="cp-row cp-tools">
                        {grant && <strong>{grant.name}</strong>}
                        <SudoButton type="button" variant="outline" isDisabled={!!status} onClick={choose}>
                            <FolderSearch size={16} />{grant ? "Change folder" : "Choose a folder"}</SudoButton>
                    </div>
                    {grant && <>
                        {buildOption}
                        <div className="cp-consent">
                            <strong>Share with OpenAI for this exploration</strong>
                            <p>Allow OpenAI to receive file and folder names, relative paths and the full extracted text of up to {limit} {limit === 1 ? "document" : "documents"}.
                                The agent chooses files without asking again. Remove sensitive files before starting.</p>
                            <p>Up to 12 billable requests. Cancelling stops future requests but cannot recall shared text.</p>
                            <SudoButton type="button" isDisabled={!!status} onClick={start}>Allow &amp; start exploration</SudoButton>
                        </div>
                    </>}
                    <button type="button" disabled={!!status} className="cp-link" onClick={() => {
                        career.cancelImport();
                        setGrant(undefined);
                        setError("");
                        setIncludeBuild(false);
                        setOffline(true);
                    }}>Explore on this device</button>
                </> : <div className="cp-row cp-tools">
                    <p role="status">{status}</p>
                    <SudoButton type="button" variant="outline" onClick={() => {
                        scanning.current?.abort();
                        career.cancelImport();
                    }}>Cancel exploration</SudoButton>
                </div>}
                {!!activity.length && <details className="cp-exploration" open><summary>Exploration activity</summary>
                    <ol>{activity.map((line, i) => <li key={i}>{line}</li>)}</ol></details>}
            </>}
            {limit === 0 ? <p role="status">This review is full. Finish it before adding more files.</p> : offline && <>
                <h2>Explore on this device</h2>
                <label className="cp-file">
                    <FolderSearch size={26} aria-hidden="true" />Choose a folder
                    <small>Local scan · PDF, DOCX, Markdown, TXT, JSON and YAML · Includes subfolders</small>
                    <input type="file" ref={input => { if (input) input.webkitdirectory = true; }} multiple disabled={!!status} onChange={event => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = "";
                        void explore(files);
                    }} />
                </label>
                <p>Automatically checks up to 32 files (40 MB) and prepares a review from up to {limit} new documents.
                    Nothing is sent to OpenAI.</p>
                {buildOption}
                <button className="cp-link" type="button" disabled={!!status} onClick={() => {
                    select([]);
                    setScan(undefined);
                    setIncludeBuild(false);
                    setOffline(false);
                }}><Sparkles size={15} />Explore with OpenAI instead</button>
            </>}
            {status && offline && <div className="cp-row">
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
                        <button type="button" disabled={!!status} className="cp-link" onClick={() => select(suggested(scan))}>Select suggested</button>
                        <button type="button" disabled={!!status} className="cp-link" onClick={() => select([])}>Clear</button>
                    </div>
                    <fieldset className="cp-documents" disabled={!!status}>
                        <legend>Document previews</legend>
                        {scan.candidates.map(({ doc, score, reviewed }, i) => <div key={doc.file}>
                            <label className="cp-check">
                                <input type="checkbox" checked={selected.includes(i)}
                                    onChange={e => select(e.target.checked ? [...selected, i] : selected.filter(n => n !== i))} />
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
                                    }} />
                                </label>)}
                            </details>
                        </div>)}
                    </fieldset>
                    {!!selected.length && !valid && <p role="alert" className="cp-error">
                        Check the selection limit and remove empty previews. JSON and YAML allow 80,000 characters each, other files 40,000.</p>}
                    <div className="cp-method">
                        <h2>On this device</h2>
                        <p>Extract labeled contacts, structured experience, bullets and skills without an API key.</p>
                        <SudoButton type="button" variant="outline" isDisabled={!valid || !!status} onClick={() => prepareLocal(documents)}>
                            Review locally</SudoButton>
                    </div>
                </>}
            </>}
            {error && <div className="cp-alert" role="alert">{error}</div>}
        </section>
    </article>;
}
