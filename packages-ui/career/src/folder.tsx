/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Folder
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { documentSchema, folderCharacters, folderLimit, reviewLimit, reviewSources, type DiscoveryEvent, type FolderGrant, type ResumeDocument, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FolderSearch, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { previewBatch, scanFolder } from "./discovery.ts";

type Scan = Awaited<ReturnType<typeof scanFolder>>;

export function FolderDiscovery({ career, previous, close, done }: {
    career: CareerAPI; previous: Review | null; close: () => void; done: (result: Review) => void;
}) {
    const [scan, setScan] = useState<Scan>();
    const [selected, setSelected] = useState<number[]>([]);
    const [approved, setApproved] = useState<ResumeDocument[]>();
    const [grant, setGrant] = useState<FolderGrant>();
    const [includeBuild, setIncludeBuild] = useState(false);
    const [shareNames, setShareNames] = useState(false);
    const [running, setRunning] = useState(false);
    const [activity, setActivity] = useState<string[]>([]);
    const [batch, setBatch] = useState<Pick<Extract<DiscoveryEvent, { kind: "preview" }>, "ticket" | "limit" | "characters">>();
    const [offline, setOffline] = useState(false);
    const batchHeading = useRef<HTMLHeadingElement>(null);
    const [reading, setReading] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const scanning = useRef<AbortController | null>(null);
    const sources = previous ? reviewSources(previous.draft) : [];
    const characterLimit = batch?.characters ?? folderCharacters;
    const limit = batch?.limit ?? Math.min(folderLimit, reviewLimit - sources.length);
    const documents = selected.map(i => scan!.candidates[i].doc);
    const characters = documents.reduce((n, doc) => n + doc.pages.join("").length, 0);
    const valid = selected.length > 0 && selected.length <= limit && characters <= characterLimit &&
        documents.every(doc => documentSchema.safeParse(doc).success);

    const consent = !!approved && approved.length === documents.length && approved.every((doc, i) => doc === documents[i]);

    useEffect(() => {
        let active = true;
        const unsubscribe = career.onDiscovery(update => {
            if (update.kind === "activity") {
                setActivity(previous => [...previous.slice(-11), update.message]);
                setStatus(update.message);
                return;
            }
            const controller = new AbortController();
            scanning.current = controller;
            setStatus("Preparing requested previews locally…");
            void previewBatch(update.files, career, controller.signal).then(result => {
                if (!active || controller.signal.aborted) return;
                select([]);
                setScan(result);
                setBatch({ ticket: update.ticket, limit: update.limit, characters: update.characters });
                setStatus("");
            }).catch(() => { if (active && !controller.signal.aborted) career.cancelImport(); });
        });
        return () => {
            active = false;
            unsubscribe();
            scanning.current?.abort();
            career.cancelImport();
        };
    }, [career]);
    useEffect(() => { if (batch) batchHeading.current?.focus(); }, [batch]);

    async function choose() {
        setGrant(undefined);
        setShareNames(false);
        setError("");
        setIncludeBuild(false);
        setActivity([]);
        setStatus("Choosing folder…");
        try { setGrant(await career.chooseFolder() ?? undefined); }
        catch { setError("Could not open the folder. Choose another folder."); }
        finally { setStatus(""); }
    }
    async function start() {
        if (!grant || !shareNames || status || running) return;
        setRunning(true);
        setShareNames(false);
        setError("");
        setStatus("Discovery Agent is planning its first step…");
        try {
            const result = await career.startDiscovery(grant.token, previous?.draft.id ?? null, "share-relative-names", includeBuild);
            if (result.ok && result.review) done(result.review);
            else setError(result.ok ? "No suggestions found." : result.message);
        } catch { setError("Could not complete discovery. Try again."); }
        finally {
            scanning.current?.abort();
            setRunning(false);
            setBatch(undefined);
            setScan(undefined);
            setApproved(undefined);
            setSelected([]);
            setGrant(undefined);
            setStatus("");
        }
    }
    async function respond(skip: boolean) {
        if (!batch || status || (!skip && (!valid || !consent))) return;
        setStatus("Continuing discovery…");
        setApproved(undefined);
        setError("");
        try {
            const accepted = await career.answerDiscovery(skip ? { ticket: batch.ticket, mode: "skip" } :
                { ticket: batch.ticket, mode: "send-selected-previews-to-openai", documents });
            if (!accepted) throw new Error();
            setBatch(undefined);
            setScan(undefined);
            setSelected([]);
        } catch {
            setStatus("");
            setError("Remove duplicate previews or files already in this review, then confirm again.");
        }
    }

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
            setScan(await scanFolder(files, sources, career, controller.signal, setStatus, includeBuild));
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
    async function prepareLocal() {
        if (!valid || status || running) return;
        setError("");
        setStatus("Preparing local suggestions…");
        try {
            const result = await career.reviewLocalFolder({ previous: previous?.draft.id ?? null, documents });
            if (result.ok && result.review) done(result.review);
            else setError(result.ok ? "No suggestions found." : result.message);
        } catch { setError("Could not prepare suggestions. Please try again."); }
        finally { setStatus(""); }
    }

    const buildOption = <label className="cp-check">
        <input type="checkbox" disabled={!!status} checked={includeBuild} onChange={event => {
            setIncludeBuild(event.target.checked);
            setShareNames(false);
            select([]);
            setScan(undefined);
        }}/>
        Include build folders (dist, build, out and target)
    </label>;

    return <article className="cp cp-import">
        <div className="cp-row cp-heading">
            <div><h1 tabIndex={-1}>Explore folder</h1><p>Discover career evidence across documents.</p></div>
            <SudoButton type="button" variant="outline" isDisabled={!!status || running} onClick={close}>
                {previous ? "Back to review" : "Back to profile"}</SudoButton>
        </div>
        <section className="cp-panel cp-editor">
            {previous && <p>New suggestions will join your saved review of {sources.length} documents.</p>}
            {!!limit && !offline && <>
                <div><h2><Sparkles size={17} aria-hidden="true"/> Discovery Agent</h2>
                    <p>Let the agent explore one directory at a time. It can follow leads, search filenames and ask to read a batch.
                        It can read PDF, DOCX, Markdown, TXT, JSON and YAML. Check previews for personal data and secrets before sharing.</p></div>
                {!running && <>
                    <SudoButton type="button" variant="outline" isDisabled={!!status} onClick={choose}>
                        <FolderSearch size={16}/>{grant ? "Change folder" : "Choose a folder"}</SudoButton>
                    {grant && <>
                        <strong>{grant.name}</strong>
                        {buildOption}
                        <p>Up to 12 OpenAI requests. Filenames and subfolder names may contain personal information.
                            The absolute path and original files stay on this device.</p>
                        <label className="cp-check"><input type="checkbox" checked={shareNames}
                            onChange={e => setShareNames(e.target.checked)}/>
                            Allow OpenAI to see names and relative paths within this folder for this session.</label>
                        <SudoButton type="button" isDisabled={!shareNames || !!status} onClick={start}>Start discovery</SudoButton>
                    </>}
                    <button type="button" disabled={!!status} className="cp-link" onClick={() => {
                        career.cancelImport();
                        setGrant(undefined);
                        setShareNames(false);
                        setError("");
                        setIncludeBuild(false);
                        setOffline(true);
                    }}>Scan locally without AI</button>
                </>}
                {!!activity.length && <details><summary>Exploration activity</summary>
                    <ol>{activity.map((line, i) => <li key={i}>{line}</li>)}</ol></details>}
                {running && <div className="cp-row">
                    <p role="status">{status || "Waiting for your review"}</p>
                    <SudoButton type="button" variant="outline" onClick={() => {
                        scanning.current?.abort();
                        career.cancelImport();
                    }}>Cancel discovery</SudoButton>
                </div>}
            </>}
            {limit === 0 ? <p role="status">This review is full. Finish it before adding more files.</p> : offline && <>
                <button className="cp-link" type="button" disabled={!!status} onClick={() => { select([]); setScan(undefined); setIncludeBuild(false); setOffline(false); }}>Back to Discovery Agent</button>
                {buildOption}
                <label className="cp-file">
                    <FolderSearch size={26} aria-hidden="true"/>Choose a folder
                    <small>Local scan · PDF, DOCX, Markdown, TXT, JSON and YAML · Includes subfolders</small>
                    <input type="file" ref={input => { if (input) input.webkitdirectory = true; }} multiple disabled={!!status} onChange={event => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = "";
                        void explore(files);
                    }}/>
                </label>
                <p>Checks up to 32 matching documents and 40 MB, prioritizing career-related names.
                    Hidden and dependency folders are skipped. Changing the folder option clears the scan. No files are changed.</p>
            </>}
            {status && offline && <div className="cp-row">
                <p role="status">{status}</p>
                {reading && <SudoButton type="button" variant="outline"
                    onClick={() => scanning.current?.abort()}>Cancel scan</SudoButton>}
            </div>}
            {scan && <>
                <div><h2 ref={batchHeading} tabIndex={-1}>{scan.candidates.length} documents available</h2>
                    <p>Choose up to {limit} files. Expand each preview to check or edit the text.
                        Previously imported documents can be selected again.</p>
                    {scan.remaining > 0 && <p className="cp-conflict">{scan.remaining} files beyond the scan limit. Choose a smaller folder to include them.</p>}
                    {!!scan.skipped.length && <details><summary>{scan.skipped.length} skipped files</summary>
                        {scan.skipped.map(line => <p key={line}>{line}</p>)}</details>}
                </div>
                {!!scan.candidates.length && <>
                    <div className="cp-row cp-select">
                        <span role="status">{selected.length} selected · {characters.toLocaleString()} / {characterLimit.toLocaleString()} characters</span>
                        {offline && <button type="button" disabled={!!status} className="cp-link" onClick={suggest}>Select suggested</button>}
                        <button type="button" disabled={!!status} className="cp-link" onClick={() => select([])}>Clear</button>
                    </div>
                    <fieldset className="cp-documents" disabled={!!status}>
                        <legend>Document previews</legend>
                        {scan.candidates.map(({ doc, score, reviewed }, i) => <div key={doc.file}>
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
                        Check the selection limit and remove empty previews. JSON and YAML allow 80,000 characters each, other files 40,000.</p>}
                    {offline && <div className="cp-method">
                        <h2>On this device</h2>
                        <p>Extract labeled contacts, structured experience, bullets and skills without an API key.</p>
                        <SudoButton type="button" variant="outline" isDisabled={!valid || !!status} onClick={prepareLocal}>
                            Review locally</SudoButton>
                    </div>}
                    {batch && <div className="cp-method cp-discovery">
                        <h2>Approve this batch</h2>
                        {documents.length > 0 && <div className="cp-batch">
                            <strong>Selected for this batch · {characters.toLocaleString()} characters</strong>
                            <ul>{documents.map(doc => <li key={doc.file}>{doc.file}</li>)}</ul>
                        </div>}
                        <p>OpenAI can receive all selected text, including personal information, with document and page numbers.
                            Approved text may be used again in later requests in this exploration. Unselected text and saved profile data stay local.</p>
                        <label className="cp-check">
                            <input type="checkbox" checked={consent} disabled={!valid || !!status}
                                onChange={e => setApproved(e.target.checked ? documents : undefined)}/>
                            I agree to send the selected preview text to OpenAI for this batch.
                        </label>
                        <SudoButton type="button" isDisabled={!valid || !consent || !!status} onClick={() => respond(false)}>
                            Send selected to OpenAI ({documents.length})</SudoButton>
                    </div>}
                </>}
                {batch && <button type="button" className="cp-link" disabled={!!status} onClick={() => respond(true)}>
                    Skip this batch</button>}
            </>}
            {error && <div className="cp-alert" role="alert">{error}</div>}
        </section>
    </article>;
}
