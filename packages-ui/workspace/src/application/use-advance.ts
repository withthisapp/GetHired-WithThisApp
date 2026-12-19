/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Advance
 */

import { useEffect, useState, type RefObject } from "react";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { FormSession } from "../applications.ts";
import type { Scan } from "./state.ts";

export function useAdvance({
    session,
    scan,
    enabled,
    active,
    assistant,
    report,
    warn,
}: {
    session: FormSession["autofill"];
    scan: Scan | undefined;
    enabled: boolean;
    active: RefObject<AbortController | undefined>;
    assistant: Pick<AssistantAPI, "run" | "cancel">;
    report(message: string): void;
    warn(message: string): void;
}) {
    const next = scan?.next;
    const [advancing, setAdvancing] = useState(false);
    useEffect(() => {
        if (
            !session ||
            session.frame !== scan?.frame ||
            !enabled ||
            !next ||
            active.current ||
            session.seen.has("review")
        ) {
            return;
        }
        const key = JSON.stringify([scan.step, "next"]);
        if (session.seen.has(key) || session.remaining <= 0) {
            return;
        }
        report("");
        setAdvancing(true);
        let deciding = false;
        let disposed = false;
        async function advance() {
            if (!session || !next) {
                return;
            }
            deciding = true;
            session.seen.add(key);
            const result = await assistant.run({ action: "next", id: next }).catch(() => undefined);
            if (disposed) {
                return;
            }
            deciding = false;
            if (result?.kind !== "progress") {
                warn("Check this step and continue manually.");
            }
            setAdvancing(false);
        }
        const timer = setTimeout(() => void advance(), 2000);
        return () => {
            clearTimeout(timer);
            setAdvancing(false);
            disposed = true;
            if (deciding) {
                assistant.cancel();
            }
        };
    }, [session, enabled, next, scan?.step, scan?.frame, assistant, active, report, warn]);
    return advancing;
}
