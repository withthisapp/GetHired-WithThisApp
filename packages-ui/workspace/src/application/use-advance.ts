/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Advance
 */

import { useEffectEvent, useLayoutEffect, useState } from "react";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { FormSession } from "../applications.ts";
import type { Scan } from "./state.ts";
import { measureAutofill } from "./run-batch.ts";

export function useAdvance({
    session,
    scan,
    enabled,
    active,
    assistant,
    application,
    report,
    warn,
}: {
    session: FormSession["autofill"];
    scan: Scan | undefined;
    enabled: boolean;
    active: FormSession["formRun"];
    assistant: Pick<AssistantAPI, "run">;
    application: Pick<FormSession, "autofillStats" | "recordAdvance">;
    report(message: string): void;
    warn(message: string): void;
}) {
    const next = scan?.next;
    const [advancing, setAdvancing] = useState(false);
    const advance = useEffectEvent(async (id: string) => {
        const meter = measureAutofill(assistant, [], application.autofillStats);
        const result = await meter.run({ action: "next", id }).catch(() => undefined);
        application.recordAdvance(meter.snapshot());
        return result;
    });
    useLayoutEffect(() => {
        if (
            !session ||
            session.frame !== scan?.frame ||
            !enabled ||
            !next ||
            active.busy ||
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
        const timer = setTimeout(() => {
            void active.execute(
                async (signal) => {
                    session.seen.add(key);
                    const result = await advance(next);
                    if (!signal.aborted && result?.kind !== "progress") {
                        warn("Check this step and continue manually.");
                    }
                },
                (busy) => {
                    deciding = busy;
                    setAdvancing(busy);
                },
            );
        }, 2000);
        return () => {
            clearTimeout(timer);
            setAdvancing(false);
            if (deciding) {
                active.cancel();
            }
        };
    }, [session, enabled, next, scan?.step, scan?.frame, active, report, warn]);
    return advancing;
}
