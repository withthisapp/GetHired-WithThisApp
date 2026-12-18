/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Import
 */

import type { CareerAPI, CareerProfile } from "@get-hired/career-profile";
import type { Review } from "@get-hired/career-profile/import";
import { useEffect, useRef, useState } from "react";
import { ImportPanel, ResumeFile } from "./resume-file.tsx";
import { FolderDiscovery } from "./folder.tsx";
import { ProfileReview } from "./review.tsx";

export default function ResumeImport({
    career,
    close,
    finish,
    initialFolder,
}: {
    initialFolder: boolean;
    career: CareerAPI;
    close: () => void;
    finish: (profile: CareerProfile) => void;
}) {
    const [folder, setFolder] = useState(initialFolder);
    const [review, setReview] = useState<Review | null>();
    const [error, setError] = useState("");
    const top = useRef<HTMLDivElement>(null);

    const [attempt, setAttempt] = useState(0);
    function reload() {
        setReview(undefined);
        setError("");
        setAttempt((previous) => previous + 1);
    }

    useEffect(() => {
        let disposed = false;
        async function restore() {
            const result = await career.pendingImport().catch(() => null);
            if (disposed) {
                return;
            }
            if (result?.ok) {
                setReview(result.review);
            } else {
                setError("Could not load saved suggestions.");
            }
        }
        void restore();
        return () => {
            disposed = true;
        };
    }, [career, attempt]);
    useEffect(() => {
        top.current?.scrollIntoView({ block: "start" });
        top.current?.querySelector("h1")?.focus({ preventScroll: true });
    }, [review, folder]);

    function content() {
        if (review === undefined) {
            return (
                <ImportPanel close={close}>
                    {error ? (
                        <div
                            role="alert"
                            className="cp-alert"
                        >
                            {error}
                            <button
                                type="button"
                                onClick={reload}
                            >
                                Retry
                            </button>
                        </div>
                    ) : (
                        <p role="status">Checking for a saved review…</p>
                    )}
                </ImportPanel>
            );
        }
        if (folder) {
            return (
                <FolderDiscovery
                    career={career}
                    previous={review}
                    close={() => (review ? void setFolder(false) : void close())}
                    done={(next) => {
                        setReview(next);
                        setFolder(false);
                    }}
                />
            );
        }
        if (review) {
            return (
                <ProfileReview
                    review={review}
                    career={career}
                    close={close}
                    addFolder={() => void setFolder(true)}
                    finish={finish}
                    reload={reload}
                />
            );
        }
        return (
            <ResumeFile
                career={career}
                done={setReview}
                close={close}
            />
        );
    }
    return <div ref={top}>{content()}</div>;
}
