/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Scan
 */

import { useState, useEffect } from "react";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import type { Scan } from "./state.ts";

type Snapshot =
    | { scan?: Scan | undefined; version?: number | undefined; invalidated?: boolean; error?: boolean }
    | undefined;

// Keep the preview mounted during a rescan, but never act on the previous page version.
export function scanStatus(snapshot: Snapshot, version: number | undefined, paused: boolean) {
    return {
        scan: snapshot?.scan,
        scanError: !!snapshot?.error,
        fresh: !!snapshot?.scan && !paused && !snapshot.error && !snapshot.invalidated && snapshot.version === version,
    };
}

export function useScan({
    assistant,
    paused,
    version,
    refreshDetails,
    refreshAnswers,
    report,
}: {
    assistant: Pick<AssistantAPI, "run">;
    paused: boolean;
    version: number | undefined;
    refreshDetails: ContactInfo["load"];
    refreshAnswers: SavedAnswers["refresh"];
    report(message: string): void;
}) {
    const [snapshot, setSnapshot] = useState<Snapshot>();
    function invalidate() {
        setSnapshot((previous) => (previous && !previous.invalidated ? { ...previous, invalidated: true } : previous));
    }
    useEffect(() => {
        if (paused) {
            invalidate();
            return;
        }
        let disposed = false;
        async function refresh() {
            const result = await assistant.run({ action: "scan" }).catch(() => undefined);
            if (result?.kind === "fields") {
                if (result.learnedDetails) {
                    await refreshDetails();
                }
                if (result.learned || result.conflicts) {
                    await refreshAnswers();
                }
            }
            if (disposed) {
                return;
            }

            if (result?.kind !== "fields") {
                setSnapshot((previous) => ({ ...previous, error: true }));
                return;
            }
            if (result.conflicts) {
                report(
                    "Your answer changed. Review the conflict in My details → Application preferences before reuse.",
                );
            } else if (result.changedDetails) {
                report("Your entry differs from My details. Open My details to update it.");
            } else if (result.learned || result.learnedDetails) {
                report("Remembered your changes locally. Review or remove them in My details.");
            }
            setSnapshot({ scan: result, version });
        }
        void refresh();
        return () => {
            disposed = true;
        };
    }, [assistant, paused, version, refreshDetails, refreshAnswers, report]);

    return {
        ...scanStatus(snapshot, version, paused),
        // Background observation changes write eligibility, not the last confirmed display.
        checking: !!snapshot?.invalidated,
        invalidate,
    };
}
