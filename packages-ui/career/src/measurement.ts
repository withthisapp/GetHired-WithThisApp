/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Measurement
 */

import { useEffect, useState } from "react";
import type { CareerAPI, Details } from "@get-hired/career-profile";
import type { ResumeVersion, ResumeOutput } from "@get-hired/career-profile/resume";

// Only the current version may publish a proof. A fast edit never presents
// the previous PDF as the file that will be exported.
export function useProof(career: Pick<CareerAPI, "renderResume">, version?: ResumeVersion, details?: Details | null) {
    const [ready, setReady] = useState<{ version: ResumeVersion; details?: Details | null; result: ResumeOutput }>();
    useEffect(() => {
        if (!version || !details || !version.name.trim()) {
            return;
        }
        let active = true;
        const timer = setTimeout(() => {
            void career
                .renderResume(version, "preview")
                .catch(() => ({ error: "Could not generate PDF." }))
                .then((result) => {
                    if (active) {
                        setReady({ version, details, result });
                    }
                });
        }, 300);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [career, version, details]);
    const result = ready && ready.version === version && ready.details === details ? ready.result : undefined;
    let status;
    if (!version) {
        status = "";
    } else if (!version.name.trim()) {
        status = "Enter a version name.";
    } else if (details === null) {
        status = "Contact details unavailable.";
    } else if (!result) {
        status = "Typesetting…";
    } else if ("error" in result) {
        status = result.error;
    } else {
        status = "";
    }
    return {
        status,
        plan: result && "plan" in result ? result.plan : undefined,
        bytes: result && "bytes" in result ? result.bytes : undefined,
    };
}
