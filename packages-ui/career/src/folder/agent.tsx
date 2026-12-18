/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Folder
 * @description Agent
 */

import type { CareerAPI } from "@get-hired/career-profile";
import type { Review, FolderGrant } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { FolderSearch, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { extractBatch } from "../discovery.ts";
import { FolderPanel, BuildOption, type FolderProps } from "./panel.tsx";

type AgentAPI = Pick<CareerAPI, "chooseFolder" | "onDiscovery" | "answerDiscovery" | "cancelImport" | "startDiscovery">;
export function AgentFolder({
    career,
    done,
    onLocal,
    ...panel
}: FolderProps & { career: AgentAPI; done(review: Review): void; onLocal(): void }) {
    const { limit, previousId } = panel;
    const [grant, setGrant] = useState<FolderGrant>();
    const [includeBuild, setIncludeBuild] = useState(false);
    const [running, setRunning] = useState(false);
    const [activity, setActivity] = useState<string[]>([]);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const activeDiscovery = useRef<AbortController | null>(null);
    useEffect(() => {
        let active = true;
        const unsubscribe = career.onDiscovery((update) => {
            if (update.kind === "activity") {
                setActivity((history) => [...history.slice(-11), update.message]);
                setStatus(update.message);
                return;
            }
            const controller = activeDiscovery.current;
            if (!controller || controller.signal.aborted) {
                return;
            }
            setStatus("Extracting document text…");
            void extractBatch(update.files, controller.signal)
                .then(async (extracted) => {
                    if (!active || controller.signal.aborted) {
                        return;
                    }
                    const accepted = await career.answerDiscovery({ ticket: update.ticket, documents: extracted });
                    if (!accepted) {
                        throw new Error();
                    }
                })
                .catch(() => {
                    if (active && !controller.signal.aborted) {
                        career.cancelImport();
                    }
                });
        });
        return () => {
            active = false;
            unsubscribe();
            activeDiscovery.current?.abort();
        };
    }, [career]);

    async function choose() {
        setGrant(undefined);
        setError("");
        setIncludeBuild(false);
        setActivity([]);
        setStatus("Choosing folder…");
        try {
            setGrant((await career.chooseFolder()) ?? undefined);
        } catch {
            setError("Could not open the folder. Choose another folder.");
        } finally {
            setStatus("");
        }
    }
    async function start() {
        if (!grant || status || running) {
            return;
        }
        const discovery = new AbortController();
        activeDiscovery.current = discovery;
        setRunning(true);
        setError("");
        setStatus("Discovery Agent is planning its first step…");
        try {
            const result = await career.startDiscovery(
                grant.token,
                previousId,
                "share-relative-names-and-document-text",
                includeBuild,
            );

            if (result.ok && result.review) {
                done(result.review);
            } else {
                setError(result.ok ? "No suggestions found." : result.message);
            }
        } catch {
            setError("Could not complete discovery. Try again.");
        } finally {
            discovery.abort();
            activeDiscovery.current = null;
            setRunning(false);
            setGrant(undefined);
            setStatus("");
        }
    }

    function cancel() {
        activeDiscovery.current?.abort();
        career.cancelImport();
    }
    return (
        <FolderPanel
            {...panel}
            busy={!!status || running}
            error={error}
        >
            <div>
                <h2 className="cp-explore-title">
                    <Sparkles
                        size={17}
                        aria-hidden="true"
                    />
                    Explore with OpenAI
                </h2>
                <p>
                    {running
                        ? grant?.name
                        : "The agent searches subfolders and reads relevant PDF, DOCX, Markdown, TXT, JSON and YAML files automatically."}
                </p>
            </div>
            {!running ? (
                <>
                    <div className="cp-row cp-tools">
                        {grant && <strong>{grant.name}</strong>}
                        <SudoButton
                            type="button"
                            variant="outline"
                            isDisabled={!!status}
                            onClick={() => void choose()}
                        >
                            <FolderSearch size={16} />
                            {grant ? "Change folder" : "Choose a folder"}
                        </SudoButton>
                    </div>
                    {grant && (
                        <>
                            <BuildOption
                                disabled={!!status}
                                checked={includeBuild}
                                onChange={setIncludeBuild}
                            />
                            <div className="cp-consent">
                                <strong>Share with OpenAI for this exploration</strong>
                                <p>
                                    Allow OpenAI to receive file and folder names, relative paths and the full extracted
                                    text of up to {limit} {limit === 1 ? "document" : "documents"}. The agent chooses
                                    files without asking again. Remove sensitive files before starting.
                                </p>
                                <p>
                                    Up to 12 billable requests. Cancelling stops future requests but cannot recall
                                    shared text.
                                </p>
                                <SudoButton
                                    type="button"
                                    isDisabled={!!status}
                                    onClick={() => void start()}
                                >
                                    Allow &amp; start exploration
                                </SudoButton>
                            </div>
                        </>
                    )}
                    <button
                        type="button"
                        disabled={!!status}
                        className="cp-link"
                        onClick={() => {
                            career.cancelImport();
                            onLocal();
                        }}
                    >
                        Explore on this device
                    </button>
                </>
            ) : (
                <div className="cp-row cp-tools">
                    <p role="status">{status}</p>
                    <SudoButton
                        type="button"
                        variant="outline"
                        onClick={cancel}
                    >
                        Cancel exploration
                    </SudoButton>
                </div>
            )}
            {!!activity.length && (
                <details
                    className="cp-exploration"
                    open
                >
                    <summary>Exploration activity</summary>
                    <ol>
                        {activity.map((line, i) => (
                            <li key={i}>{line}</li>
                        ))}
                    </ol>
                </details>
            )}
        </FolderPanel>
    );
}
