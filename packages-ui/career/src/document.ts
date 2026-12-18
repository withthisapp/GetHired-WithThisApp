/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Document
 */

import { documentFile, documentLimit, maxPages, type ResumeDocument } from "@get-hired/career-profile/import";

async function pdfPages(bytes: Uint8Array, signal: AbortSignal) {
    const [pdf, { default: Worker }] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.mjs?worker"),
    ]);
    signal.throwIfAborted();
    const port = new Worker();
    const worker = pdf.PDFWorker.create({ port });
    const abort = () => {
        port.terminate();
        worker.destroy();
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
        const task = pdf.getDocument({ data: bytes, worker, useWasm: false });
        const doc = await task.promise;
        if (doc.numPages > maxPages) {
            throw new Error("Too many pages.");
        }
        const pages = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            const content = await page.getTextContent();
            pages.push(
                content.items
                    .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
                    .join("")
                    .trim(),
            );
            page.cleanup();
        }
        return pages;
    } finally {
        signal.removeEventListener("abort", abort);
        if (!signal.aborted) {
            abort();
        }
    }
}

async function wordText(bytes: Uint8Array) {
    const { unzipSync } = await import("fflate");
    let size = 0;
    const files = unzipSync(bytes, {
        filter(entry) {
            if (!/^word\/(document|header\d+|footer\d+)\.xml$/.test(entry.name)) {
                return false;
            }
            size += entry.originalSize;
            if (size > 8 * 1024 * 1024) {
                throw new Error("Document too large.");
            }
            return true;
        },
    });
    if (!files["word/document.xml"]) {
        throw new Error("Invalid document.");
    }
    return Object.values(files)
        .map((content) => {
            const xml = new TextDecoder().decode(content);
            if (xml.includes("<!DOCTYPE")) {
                throw new Error("Unsupported document.");
            }
            const doc = new DOMParser().parseFromString(xml, "application/xml");
            if (doc.querySelector("parsererror")) {
                throw new Error("Invalid document.");
            }
            return Array.from(doc.getElementsByTagNameNS("*", "p"), (paragraph) =>
                Array.from(paragraph.getElementsByTagNameNS("*", "t"), (node) => node.textContent).join(""),
            ).join("\n");
        })
        .join("\n")
        .trim();
}

export async function extractPages(file: File, cancel?: AbortSignal) {
    if (!documentFile.test(file.name)) {
        throw new Error("Choose a PDF, DOCX, Markdown, TXT, JSON or YAML file.");
    }
    if (file.size > 10 * 1024 * 1024) {
        throw new Error("Choose a file under 10 MB.");
    }
    let pages: string[];
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        cancel?.throwIfAborted();
        if (/\.pdf$/i.test(file.name)) {
            const timeout = AbortSignal.timeout(15000);
            const signal = cancel ? AbortSignal.any([cancel, timeout]) : timeout;
            pages = await Promise.race([
                pdfPages(bytes, signal),
                new Promise<never>((_, reject) => {
                    signal.addEventListener("abort", () => void reject(signal.reason), { once: true });
                }),
            ]);
        } else if (/\.docx$/i.test(file.name)) {
            pages = [await wordText(bytes)];
        } else {
            pages = [new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim()];
        }
    } catch {
        throw new Error("Could not read this file. Use an unlocked text PDF (up to 20 pages), DOCX or UTF-8 text.");
    }
    if (!pages.join("").trim()) {
        throw new Error("No text found. Convert scanned pages to searchable text first.");
    }
    return pages;
}

export async function readResume(file: File, cancel?: AbortSignal): Promise<ResumeDocument> {
    const pages = await extractPages(file, cancel);
    const limit = documentLimit(file.name);
    if (pages.join("").length > limit) {
        throw new Error("Shorten the resume to " + limit.toLocaleString() + " characters or fewer.");
    }
    return { file: file.name, pages };
}
