/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Proof
 */

import type { CareerAPI, Details } from "@get-hired/career-profile";
import type { ResumeVersion } from "@get-hired/career-profile/resume";
import { usage } from "@get-hired/career-profile/layout";
import { useEffect, useRef, useState } from "react";
import { measure } from "./measurement.ts";
import "./proof.css";

export function Proof({ career, version, bytes }: { career: CareerAPI; version: ResumeVersion; bytes?: never } |
    { bytes: Uint8Array; career?: never; version?: never }) {
    const holder = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState("Preparing preview…");
    useEffect(() => {
        let active = true;
        const target = holder.current!;
        target.replaceChildren();
        setStatus("Preparing preview…");
        async function preview() {
            const result = bytes ? { bytes } : await career.renderResume(version, "preview");
            if (!active) return;
            if (!("bytes" in result)) {
                setStatus("error" in result ? result.error : "Preview unavailable.");
                return;
            }
            const [pdf, { default: Worker }] = await Promise.all([
                import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.mjs?worker"),
            ]);
            if (!active) return;
            const port = new Worker();
            const worker = pdf.PDFWorker.create({ port });
            try {
                const doc = await pdf.getDocument({ data: new Uint8Array(result.bytes), worker, useWasm: false }).promise;
                if (doc.numPages > (bytes ? 10 : version.pages === "auto" ? 2 : version.pages)) throw new Error();
                for (let n = 1; active && n <= doc.numPages; n++) {
                    const page = await doc.getPage(n);
                    const canvas = document.createElement("canvas");
                    const viewport = page.getViewport({ scale: 2 });
                    canvas.width = viewport.width;
                    canvas.height = viewport.height;
                    canvas.setAttribute("aria-label", "Resume page " + n);
                    await page.render({ canvas, viewport }).promise;
                    if (active) target.appendChild(canvas);
                }
                if (active) {
                    setStatus(doc.numPages + (doc.numPages === 1 ? " page" : " pages") + " · PDF proof");
                }
            } finally { worker.destroy(); port.terminate(); }
        }
        const timer = window.setTimeout(() => {
            void preview().catch(() => { if (active) setStatus("Could not display PDF. Try reducing the selection."); });
        }, 350);
        return () => { active = false; clearTimeout(timer); };
    }, [version, career, bytes]);
    return <div className="rv-proof"><p role="status">{status}</p><div ref={holder}/></div>;
}

export function ResumeStats({ career, version, details }: {
    career: CareerAPI; version: ResumeVersion; details?: Details | null;
}) {
    const host = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState("Measuring…");
    useEffect(() => {
        if (!details) { setStatus(details === null ? "Details unavailable" : "Measuring…"); return; }
        let active = true;
        void career.read().then(result => {
            if (!active) return;
            if (!result.ok) throw new Error();
            const plan = measure(host.current!, version, result.profile, details);
            const stats = usage(plan, version.pages);
            const count = plan.pages.length;
            const overflow = plan.tooTall || count > (version.pages === "auto" ? 2 : version.pages);
            setStatus(count + (count === 1 ? " page" : " pages") + " · " + stats.percent + "% used" +
                (overflow ? " · Reduce content before exporting" : ""));
        }).catch(() => { if (active) setStatus("Review selection in the editor"); });
        return () => { active = false; };
    }, [career, version, details]);
    return <><div className="rv-measure" aria-hidden="true" ref={host}/><span>{status}</span></>;
}
