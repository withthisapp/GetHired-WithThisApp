/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Tracker
 * @description Postings
 */

import type { DatabaseSync } from "node:sqlite";
import type { TrackSource } from "@get-hired/career-application";

const plain = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

export function identity(link: string) {
    if (!link) {
        return { url: "", external: "" };
    }
    const u = new URL(link);
    if (u.protocol !== "https:" || u.username || u.password) {
        throw new Error("Invalid job link");
    }
    u.hash = "";
    for (const name of [...u.searchParams.keys()]) {
        if (!/^(job_?id|gh_jid|currentJobId|jk|vjk|requisitionId|postingId|id)$/i.test(name)) {
            u.searchParams.delete(name);
        }
    }
    u.searchParams.sort();
    u.pathname = u.pathname.replace(/\/+$/, "");
    const host = u.hostname;
    const path = u.pathname;
    const q = u.searchParams;
    let id;
    if (/(^|\.)linkedin\.com$/.test(host)) {
        id = q.get("currentJobId") ?? path.match(/\/jobs\/view\/(?:.*-)?(\d+)$/)?.[1];
    } else if (/(^|\.)indeed\.com$/.test(host)) {
        id = q.get("jk") ?? q.get("vjk");
    } else if (/(^|\.)greenhouse\.io$/.test(host)) {
        id = q.get("gh_jid") ?? path.match(/\/jobs\/(\d+)/)?.[1];
    } else if (/(^|\.)(lever\.co|ashbyhq\.com)$/.test(host)) {
        id = path.match(/^\/[^/]+\/([^/]+)/)?.[1];
    } else if (/(^|\.)(myworkdayjobs|myworkdaysite)\.com$/.test(host)) {
        id = path.match(/_([^/]+)(?:\/apply(?:\/[^/]+)?)?$/)?.[1];
    } else {
        id = q.get("jobId") ?? q.get("requisitionId") ?? q.get("gh_jid");
    }
    return { url: u.href, external: id ? host.replace(/^www\./, "") + "/" + id : "" };
}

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

export function findPosting(db: DatabaseSync, source: TrackSource, external: string) {
    const { url } = source;
    const stable = url && !/\/(form|apply|application|jobs|search|careers)?$/i.test(url);
    const exact = db
        .prepare(
            `SELECT id FROM job_postings
        WHERE (external=? AND external<>'') OR (url=? AND url<>'' AND (external='' OR ?='' OR external=?))
        ORDER BY external=? DESC, rowid DESC LIMIT 1`,
        )
        .get(external, stable ? url : "", external, external, external);
    if (exact) {
        return { posting: String(exact.id), similar: false };
    }
    if (source.jobId && source.description && !external) {
        const cached = db
            .prepare(
                "SELECT id FROM job_postings WHERE url=? AND description=? AND external='' ORDER BY rowid DESC LIMIT 1",
            )
            .get(url, source.description);
        if (cached) {
            return { posting: String(cached.id), similar: false };
        }
    }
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
                return { posting: String(row.id), similar: true };
            }
        }
    }

    return undefined;
}
