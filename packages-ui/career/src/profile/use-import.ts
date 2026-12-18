/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Use Import
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { startTransition, useEffect, useRef, useState } from "react";

export function useImport(career: Pick<CareerAPI, "pendingImport">) {
    const [importing, setImporting] = useState<"resume" | "folder">();
    const [pending, setPending] = useState(false);
    const importButton = useRef<HTMLButtonElement | null>(null);
    function openImport(button: HTMLButtonElement, mode: "folder" | "resume") {
        importButton.current = button;
        startTransition(() => void setImporting(mode));
    }
    function leaveImport() {
        setImporting(undefined);
        requestAnimationFrame(() => importButton.current?.focus());
    }
    useEffect(() => {
        if (importing) {
            return;
        }
        let active = true;
        void career
            .pendingImport()
            .then((result) => {
                if (active && result.ok) {
                    setPending(!!result.review);
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [career, importing]);

    return { importing, pending, openImport, leaveImport };
}
