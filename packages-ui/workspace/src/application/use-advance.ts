/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Advance
 */

import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { FormSession } from "../applications.ts";
import type { Scan } from "./state.ts";
import { measureAutofill } from "./run-batch.ts";

export function useAdvance({
    session,
    scan,
    enabled,
    fresh,
    active,
    assistant,
    application,
    report,
    warn,
}: {
    session: FormSession["autofill"];
    scan: Scan | undefined;
    enabled: boolean;
    fresh: boolean;
    active: FormSession["formRun"];
    assistant: Pick<AssistantAPI, "run">;
    application: Pick<FormSession, "autofillStats" | "recordStats">;
    report(message: string): void;
    warn(message: string): void;
}) {
    const next = scan?.next;
    const [advancing, setAdvancing] = useState(false);
    const current = useEffectEvent(() => fresh);
    const afterScan = useRef<(() => void) | undefined>(undefined);
    const advance = useEffectEvent(async (id: string, owner: NonNullable<FormSession["autofill"]>) => {
        const meter = measureAutofill(assistant, application.autofillStats, session?.automaticJob);
        const result = await meter.run({ action: "next", id }).catch(() => undefined);
        application.recordStats(owner, meter.snapshot());
        return result;
    });
    useLayoutEffect(() => {
        if (!session || session.frame !== scan?.frame || !enabled || !next || active.busy) {
            return;
        }
        // Reserve the step here. Changing the enable flag on dispatch would
        // make a later render cancel the request it just started.
        if (session.tasks.advanced.has(scan.step)) {
            return;
        }
        report("");
        setAdvancing(true);
        let deciding = false;
        // Ordinary observer versions do not restart the grace period. If
        // expiry overlaps a read, wait for its receipt before dispatching.
        const proceed = () => {
            afterScan.current = undefined;
            void active.execute(
                async (signal) => {
                    session.tasks.advanced.add(scan.step);
                    const result = await advance(next, session);
                    if (!signal.aborted && result?.kind !== "progress") {
                        warn("Check this step and continue manually.");
                    }
                },
                (busy) => {
                    deciding = busy;
                    setAdvancing(busy);
                },
            );
        };
        const timer = setTimeout(() => {
            if (current()) {
                proceed();
            } else {
                afterScan.current = proceed;
            }
        }, 2000);
        return () => {
            clearTimeout(timer);
            afterScan.current = undefined;
            setAdvancing(false);
            if (deciding) {
                active.cancel();
            }
        };
    }, [session, enabled, next, scan?.step, scan?.frame, scan?.token, active, report, warn]);
    useLayoutEffect(() => {
        if (fresh) {
            afterScan.current?.();
        }
    }, [fresh]);
    return advancing;
}
