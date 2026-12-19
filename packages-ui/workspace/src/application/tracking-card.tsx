/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Tracking Card
 */

import type { AssistantPanelState } from "../applications.ts";

export function TrackingCard({
    tracking,
    viewRecord,
    stopAutofill,
    busy,
}: Pick<AssistantPanelState, "tracking" | "viewRecord" | "stopAutofill"> & { busy: boolean }) {
    const { match } = tracking;
    const getMatchLabel = () => {
        if (tracking.similar) {
            return "Possible match";
        }
        if (tracking.duplicate) {
            return "Previously tracked";
        }
        return "History";
    };
    return (
        <>
            {tracking.error && (
                <p
                    role="alert"
                    className="ga-error"
                >
                    {tracking.error}
                </p>
            )}
            {match && (
                <details
                    className="ga-tracking"
                    open={tracking.duplicate || !!tracking.similar}
                >
                    <summary>
                        {getMatchLabel()} · {match.status}
                    </summary>
                    <small>
                        {match.title} · {new Date(match.applied ?? match.created).toLocaleDateString()}
                    </small>
                    {match.resume && <small>{match.resume}</small>}
                    <div className="ga-row">
                        <button
                            type="button"
                            className="ga-link"
                            onClick={() => void viewRecord(match.id)}
                        >
                            View application
                        </button>
                        {!tracking.similar && ["Saved", "Applying"].includes(match.status) && (
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy}
                                onClick={() => {
                                    stopAutofill();
                                    tracking.markApplied();
                                }}
                            >
                                Mark applied
                            </button>
                        )}
                    </div>
                    {match.status === "Applying" && !tracking.similar && (
                        <small>Only mark applied after submitting on the site.</small>
                    )}
                </details>
            )}
            {tracking.available && (!match || tracking.similar) && (
                <button
                    type="button"
                    className="ga-link"
                    disabled={busy || !tracking.ready}
                    onClick={tracking.save}
                >
                    Save job
                </button>
            )}
        </>
    );
}
