/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Tracker
 * @description Postings
 */

import type { DatabaseSync } from "node:sqlite";
import type { TrackSource } from "@get-hired/career-application";
import { stablePostingLink } from "@get-hired/career-application/route";

const plain = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

function similarText(a: string, b: string) {
    const words = (s: string) => new Set(plain(s).match(/[\p{L}\d]+/gu));
    const x = words(a);
    const y = words(b);
    if (Math.min(x.size, y.size) < 12) {
        return false;
    }
    let overlap = 0;
    for (const word of x) {
        if (y.has(word)) {
            overlap++;
        }
    }
    return overlap / (x.size + y.size - overlap) >= 0.8;
}

export function exactPosting(db: DatabaseSync, source: TrackSource, external: string) {
    const { url } = source;
    if (external) {
        const exact = db
            .prepare("SELECT id FROM job_postings WHERE external=? ORDER BY rowid DESC LIMIT 1")
            .get(external);
        return exact && String(exact.id);
    }
    if (stablePostingLink(url)) {
        const linked = db
            .prepare("SELECT id FROM job_postings WHERE url=? AND external='' ORDER BY rowid DESC LIMIT 1")
            .get(url);
        return linked && String(linked.id);
    }
    if (source.jobId && source.description) {
        const cached = db
            .prepare(
                "SELECT id FROM job_postings WHERE url=? AND description=? AND external='' ORDER BY rowid DESC LIMIT 1",
            )
            .get(url, source.description);
        return cached && String(cached.id);
    }
    return undefined;
}

export function similarPosting(db: DatabaseSync, source: TrackSource) {
    if (source.description || source.employer) {
        const candidates = db.prepare("SELECT * FROM job_postings ORDER BY rowid DESC").iterate();
        for (const row of candidates) {
            const metadata =
                source.employer &&
                source.location &&
                plain(source.employer) === plain(String(row.employer)) &&
                plain(source.title) === plain(String(row.title)) &&
                plain(source.location) === plain(String(row.location));
            if (
                metadata ||
                (source.description &&
                    (plain(source.description) === plain(String(row.description)) ||
                        similarText(source.description, String(row.description))))
            ) {
                return String(row.id);
            }
        }
    }

    return undefined;
}
