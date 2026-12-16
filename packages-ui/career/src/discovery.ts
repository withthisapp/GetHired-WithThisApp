/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Discovery
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { documentSchema, type ResumeDocument, type SourceDraft } from "@get-hired/career-profile/import";
import { readResume } from "./document.ts";

const career = /r[ée]sum[ée]|\bcv\b|career|portfolio|promotion|performance|review|achievement|certificate|project|简历|履历|项目|述职|绩效|证书/i;
const evidence = /experience|education|skills?|accomplishments?|responsibilities|contributions?|delivered|implemented|led\s|经历|负责|主导|成果|技能/i;
const excluded = /^(node_modules|dist|build|coverage|vendor|__pycache__|target|out|cache|__MACOSX)$/i;

export interface Candidate {
    doc: ResumeDocument;
    hash: string;
    score: number;
    reviewed: boolean;
}

async function fingerprint(pages: string[]) {
    const bytes = new TextEncoder().encode(JSON.stringify(pages));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

// The picker supplies individual read-only File objects. Never resolve a path from the model or page.
export async function scanFolder(files: File[], existing: SourceDraft[], api: CareerAPI,
    signal: AbortSignal, progress: (message: string) => void) {
    const candidates: Candidate[] = [];
    const skipped: string[] = [];
    const known = new Set(existing.map(s => s.fingerprint));
    const eligible = files.flatMap(file => {
        const parts = file.webkitRelativePath.split("/").slice(1);
        if (!parts.length || parts.some(p => !p || p.startsWith(".") || excluded.test(p)) ||
            !/\.(pdf|docx|txt|md|markdown)$/i.test(file.name) || file.name.startsWith("~$")) return [];
        const path = parts.join("/");
        const score = Number(career.test(file.name)) * 3 + Number(career.test(path));
        return [{ file, path, score }];
    }).sort((a, b) => b.score - a.score || b.file.lastModified - a.file.lastModified);
    let bytes = 0;
    let attempts = 0;
    for (const { file, path, score } of eligible) {
        signal.throwIfAborted();
        if (attempts >= 32) break;
        attempts++;
        progress("Reading " + attempts + " of " + Math.min(32, eligible.length) + " · " + path);
        if (bytes + file.size > 40 * 1024 * 1024 || file.size > 10 * 1024 * 1024) {
            skipped.push(path + " · Size limit");
            continue;
        }
        bytes += file.size;
        try {
            const { pages } = await readResume(file, signal);
            const doc = documentSchema.parse({ file: path, pages });
            const hash = await fingerprint(pages);
            if (known.has(hash)) {
                skipped.push(path + " · Duplicate text or already in review");
                continue;
            }
            known.add(hash);
            const sample = pages.join("\n");
            const structured = /(?:company|school|organization|employer|degree|role|公司|学校|职位)[:：]|\s[|·]\s/.test(sample);
            const rank = score + Number(evidence.test(sample)) * 2 + Number(career.test(sample)) + Number(structured) * 2;
            candidates.push({ doc, hash, score: rank, reviewed: false });
        } catch {
            signal.throwIfAborted();
            skipped.push(path + " · Unreadable, empty or over the document limits");
        }
    }
    signal.throwIfAborted();
    const reviewed = new Set(await api.reviewedDocuments(candidates.map(c => c.hash)).catch(() => []));
    signal.throwIfAborted();
    for (const c of candidates) c.reviewed = reviewed.has(c.hash);
    candidates.sort((a, b) => Number(a.reviewed) - Number(b.reviewed) || b.score - a.score);
    return { candidates, skipped, remaining: eligible.length - attempts };
}
