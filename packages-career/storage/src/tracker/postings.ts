/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Tracker
 * @description Postings
 */

import type { DatabaseSync } from "node:sqlite";
import type { TrackSource } from "@get-hired/career-application";
import { stablePostingLink } from "@get-hired/career-application/route";

const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
const plain = (value: string) => normalize(value).replace(/\s+/g, " ").trim();

function descriptionMatcher(description: string) {
    const text = plain(description);
    const words = /[\p{L}\d]+/gu;
    const expected = new Set(text.match(words));
    if (expected.size < 12) {
        return (value: string) => plain(value) === text;
    }
    return (value: string) => {
        const seen = new Set<string>();
        let overlap = 0;
        for (const [word] of normalize(value).matchAll(words)) {
            if (seen.has(word)) {
                continue;
            }
            seen.add(word);
            if (expected.has(word)) {
                overlap++;
            } else if ((seen.size - overlap) * 4 > expected.size) {
                // Even a complete match now falls below 80% of the union.
                return false;
            }
        }
        return seen.size >= 12 && overlap / (expected.size + seen.size - overlap) >= 0.8;
    };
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
    const metadata =
        source.employer && source.location
            ? { employer: plain(source.employer), title: plain(source.title), location: plain(source.location) }
            : undefined;
    if (!source.description && !metadata) {
        return undefined;
    }
    let matches: ReturnType<typeof descriptionMatcher> | undefined;
    const candidates = db
        .prepare("SELECT id, title, employer, location, description FROM job_postings ORDER BY rowid DESC")
        .iterate();
    for (const row of candidates) {
        if (
            metadata &&
            metadata.employer === plain(String(row.employer)) &&
            metadata.title === plain(String(row.title)) &&
            metadata.location === plain(String(row.location))
        ) {
            return String(row.id);
        }
        if (source.description) {
            const candidate = String(row.description);
            if (candidate === source.description || (matches ??= descriptionMatcher(source.description))(candidate)) {
                return String(row.id);
            }
        }
    }
    return undefined;
}
