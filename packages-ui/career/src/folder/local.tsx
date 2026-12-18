/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Folder
 * @description Local
 */

import type { CareerAPI } from "@get-hired/career-profile";
import type { Review, ResumeDocument, SourceDraft } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FolderSearch, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { scanFolder } from "../discovery.ts";
import { FolderPanel, BuildOption, type FolderProps } from "./panel.tsx";
import { suggested, selection, type Scan } from "./selection.ts";
import { DocumentPreviews } from "./previews.tsx";

export function LocalFolder({
    career,
    done,
    onAgent,
    sources,
    ...panel
}: FolderProps & {
    career: Pick<CareerAPI, "reviewLocalFolder" | "reviewedDocuments">;
    done(review: Review): void;
    onAgent(): void;
    sources: SourceDraft[];
}) {
    const { limit, previousId } = panel;
    const [scan, setScan] = useState<Scan>();
    const [selected, setSelected] = useState<number[]>([]);
    const [includeBuild, setIncludeBuild] = useState(false);
    const [reading, setReading] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const scanning = useRef<AbortController | null>(null);

    useEffect(() => () => void scanning.current?.abort(), []);
    function resetScan() {
        select([]);
        setScan(undefined);
    }
    function edit(index: number, page: number, value: string) {
        const candidate = scan?.candidates[index];
        if (!scan || !candidate) {
            return;
        }
        const pages = candidate.doc.pages.with(page, value);
        const candidates = scan.candidates.with(index, {
            ...candidate,
            doc: { ...candidate.doc, pages },
            reviewed: false,
        });
        setScan({ ...scan, candidates });
        setError("");
    }
    function select(indices: number[]) {
        setSelected(indices);
        setError("");
    }
    async function explore(files: File[]) {
        if (status) {
            return;
        }
        resetScan();
        if (!files.length) {
            setError("No files in this folder. Choose a folder with career documents.");
            return;
        }
        const controller = new AbortController();
        scanning.current = controller;
        setReading(true);
        setStatus("Finding documents on this device…");
        try {
            const result = await scanFolder(files, sources, career, controller.signal, setStatus, includeBuild);
            controller.signal.throwIfAborted();
            setReading(false);
            const indices = suggested(result, limit);
            const { valid, documents } = selection(result, indices, limit);
            if (valid && (await prepareLocal(documents))) {
                return;
            }
            if (!indices.length) {
                setError("No new career documents found. Choose another folder or review files manually.");
            }
            setScan(result);
            setSelected(indices);
        } catch {
            setError(
                controller.signal.aborted ? "Scan cancelled." : "Could not scan the folder. Try a smaller folder.",
            );
        } finally {
            scanning.current = null;
            setReading(false);
            setStatus("");
        }
    }
    async function prepareLocal(selectedDocuments: ResumeDocument[]) {
        setError("");
        setStatus("Preparing local suggestions…");
        try {
            const result = await career.reviewLocalFolder({
                previous: previousId,
                documents: selectedDocuments,
            });
            if (result.ok && result.review) {
                done(result.review);
                return true;
            }
            setError(result.ok ? "No suggestions found." : result.message);
        } catch {
            setError("Could not prepare suggestions. Please try again.");
        } finally {
            setStatus("");
        }

        return undefined;
    }

    return (
        <FolderPanel
            {...panel}
            busy={!!status}
            error={error}
        >
            <h2>Explore on this device</h2>
            <label className="cp-file">
                <FolderSearch
                    size={26}
                    aria-hidden="true"
                />
                Choose a folder
                <small>Local scan · PDF, DOCX, Markdown, TXT, JSON and YAML · Includes subfolders</small>
                <input
                    type="file"
                    ref={(input) => {
                        if (input) {
                            input.webkitdirectory = true;
                        }
                    }}
                    multiple
                    disabled={!!status}
                    onChange={(event) => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = "";
                        void explore(files);
                    }}
                />
            </label>
            <p>
                Automatically checks up to 32 files (40 MB) and prepares a review from up to {limit} new documents.
                Nothing is sent to OpenAI.
            </p>
            <BuildOption
                disabled={!!status}
                checked={includeBuild}
                onChange={(value) => {
                    setIncludeBuild(value);
                    resetScan();
                }}
            />
            <button
                className="cp-link"
                type="button"
                disabled={!!status}
                onClick={onAgent}
            >
                <Sparkles size={15} />
                Explore with OpenAI instead
            </button>
            {status && (
                <div className="cp-row">
                    <p role="status">{status}</p>
                    {reading && (
                        <SudoButton
                            type="button"
                            variant="outline"
                            onClick={() => scanning.current?.abort()}
                        >
                            Cancel scan
                        </SudoButton>
                    )}
                </div>
            )}

            {scan && (
                <DocumentPreviews
                    scan={scan}
                    selected={selected}
                    limit={limit}
                    busy={!!status}
                    select={select}
                    edit={edit}
                    prepareLocal={prepareLocal}
                />
            )}
        </FolderPanel>
    );
}
