/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Proof
 */

import type { CareerAPI, Details } from "@get-hired/career-profile";
import type { Plan, ResumeVersion } from "@get-hired/career-profile/resume";
import { usage } from "@get-hired/career-profile/layout";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useProof } from "./measurement.ts";
import "./proof.css";

export function Proof({
    career,
    version,
    bytes,
    width,
    onResize,
    onReady,
    plan,
}:
    | {
          career: Pick<CareerAPI, "renderResume">;
          version: ResumeVersion;
          bytes?: never;
          width?: never;
          onResize?: never;
          onReady?: never;
          plan?: never;
      }
    | {
          bytes: Uint8Array;
          width?: number;
          onReady?: (ready: boolean) => void;
          onResize?: (bounds: { width: number; height: number }) => void;
          plan?: Plan | undefined;
          career?: never;
          version?: never;
      }) {
    const holder = useRef<HTMLDivElement>(null);
    const scroller = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (!onResize) {
            return;
        }
        const observer = new ResizeObserver(([entry]) => {
            if (entry) {
                onResize(entry.contentRect);
            }
        });
        observer.observe(scroller.current!);
        return () => void observer.disconnect();
    }, [onResize]);
    useLayoutEffect(() => {
        if (!width) {
            return;
        }
        const area = scroller.current!;
        const pages = holder.current!;
        const centerX = area.scrollLeft + area.clientWidth / 2;
        const centerY = area.scrollTop + area.clientHeight / 2;
        // Anchor to the page under the viewport center, excluding gaps between pages.
        const canvases = [...pages.querySelectorAll("canvas")];
        const page = canvases.find((c) => c.offsetTop + c.offsetHeight >= centerY) ?? canvases.at(-1);
        const x = (centerX - pages.offsetLeft) / pages.offsetWidth;
        const y = page && (centerY - page.offsetTop) / page.offsetHeight;
        pages.style.width = width + "px";
        if (page && y !== undefined) {
            area.scrollLeft = pages.offsetLeft + x * pages.offsetWidth - area.clientWidth / 2;
            const anchor = page.offsetHeight <= area.clientHeight ? 0.5 : y;
            area.scrollTop = page.offsetTop + anchor * page.offsetHeight - area.clientHeight / 2;
        }
    }, [width]);
    const [reading, setReading] = useState<string[]>([]);
    const [status, setStatus] = useState("Preparing preview…");
    useEffect(() => {
        const controller = new AbortController();
        const isActive = () => !controller.signal.aborted;
        const target = holder.current!;
        target.replaceChildren();
        setReading([]);
        onReady?.(false);
        setStatus("Preparing preview…");
        async function preview() {
            const result = bytes ? { bytes } : await career.renderResume(version, "preview");
            if (!isActive()) {
                return;
            }
            if (!("bytes" in result)) {
                setStatus("error" in result ? result.error : "Preview unavailable.");
                return;
            }
            const [pdf, { default: Worker }] = await Promise.all([
                import("pdfjs-dist"),
                import("pdfjs-dist/build/pdf.worker.mjs?worker"),
            ]);
            if (!isActive()) {
                return;
            }
            const port = new Worker();
            const worker = pdf.PDFWorker.create({ port });
            try {
                const doc = await pdf.getDocument({ data: new Uint8Array(result.bytes), worker, useWasm: false })
                    .promise;
                const getPageLimit = () => {
                    if (bytes) {
                        return 10;
                    }
                    if (version.pages === "auto") {
                        return 2;
                    }
                    return version.pages;
                };
                if (doc.numPages > getPageLimit()) {
                    throw new Error();
                }
                const expected = plan ?? ("plan" in result ? result.plan : undefined);
                // Compare text in reading order. Ignore layout spacing and contact separators.
                const normalize = (text: string) =>
                    text
                        .normalize("NFKC")
                        .toLowerCase()
                        .replace(/[\s·•|]/g, "");
                const pages: string[] = [];
                let verified = expected?.pages.length === doc.numPages;
                for (let n = 1; isActive() && n <= doc.numPages; n++) {
                    const page = await doc.getPage(n);
                    const content = await page.getTextContent().catch(() => undefined);
                    const actual =
                        content?.items
                            .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
                            .join("")
                            .trim() ?? "";
                    pages.push(actual);
                    if (expected) {
                        const text =
                            expected.pages[n - 1]
                                ?.map((row) => (row.label ? row.label + ":" : "") + row.text + (row.right ?? ""))
                                .join("") ?? "";
                        verified &&= normalize(actual) === normalize(text);
                    }
                    const canvas = document.createElement("canvas");
                    const viewport = page.getViewport({ scale: 2 });
                    canvas.width = viewport.width;
                    canvas.height = viewport.height;
                    canvas.setAttribute("aria-label", "Resume page " + n);
                    await page.render({ canvas, viewport }).promise;
                    if (isActive()) {
                        target.appendChild(canvas);
                    }
                }
                if (isActive()) {
                    setReading(pages);
                    onReady?.(true);
                    const getProofStatus = () => {
                        if (expected) {
                            if (verified) {
                                return " · Text verified";
                            }
                            return " · Check PDF text and reading order";
                        }
                        return " · No comparison plan";
                    };
                    const fileLabel = onReady ? "Selected file · " : "Saved file · ";
                    setStatus(
                        (expected ? "Draft · " : fileLabel) +
                            doc.numPages +
                            (doc.numPages === 1 ? " page" : " pages") +
                            " · PDF proof" +
                            getProofStatus(),
                    );
                }
            } finally {
                worker.destroy();
                port.terminate();
            }
        }
        const timer = window.setTimeout(
            () => {
                void preview().catch(() => {
                    if (isActive()) {
                        target.replaceChildren();
                        const message =
                            bytes && !plan
                                ? "Could not display the saved PDF."
                                : "Could not display PDF. Try reducing the selection.";
                        setStatus(onReady ? "Could not display the selected PDF." : message);
                    }
                });
            },
            bytes ? 0 : 300,
        );
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [version, career, bytes, plan, onReady]);
    return (
        <div className="rv-proof">
            <p role="status">{status}</p>
            {!!reading.length && (
                <details className="rv-reading">
                    <summary>Read PDF text</summary>
                    {reading.map((text, index) => (
                        <section key={index}>
                            <strong>Page {index + 1}</strong>
                            <p>{text || "No readable text on this page."}</p>
                        </section>
                    ))}
                </details>
            )}
            <div className="rv-pages" ref={scroller}>
                <div ref={holder} />
            </div>
        </div>
    );
}

export function ResumeStats({
    career,
    version,
    details,
}: {
    career: Pick<CareerAPI, "renderResume">;
    version: ResumeVersion;
    details?: Details | null | undefined;
}) {
    const { plan, status } = useProof(career, version, details);
    if (!plan) {
        return <span>{status}</span>;
    }
    const stats = usage(plan, version.pages);
    const count = plan.pages.length;
    return (
        <span>
            {count} {count === 1 ? "page" : "pages"} · {stats.percent}% used{status && " · " + status}
        </span>
    );
}
