/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Route
 */

// Only explicit ATS paths can reconnect a posting after navigation. Never
// use a title, a referring domain, or an unrelated job on the same board.
export function applicationRoute(link?: string) {
    if (!link || !URL.canParse(link)) {
        return;
    }
    const { protocol, origin, hostname, pathname, searchParams, hash, username, password } = new URL(link);
    if (protocol !== "https:" || username || password) {
        return;
    }
    const path = pathname.replace(/\/+$/, "");
    if (/\.(myworkdayjobs|myworkdaysite)\.com$/.test(hostname) && path.includes("/job/")) {
        return origin + path.replace(/\/apply(?:\/applyManually)?$/, "");
    }
    if (hostname === "jobs.lever.co" || hostname === "jobs.ashbyhq.com") {
        const base = path.replace(/\/(apply|application)$/, "");
        if (/^\/[^/]+\/[^/]+$/.test(base)) {
            return origin + base;
        }
    }

    // A separate application must retain the full, job-specific path.
    const job = path.match(/^(.*\/(?:jobs?|positions|openings)\/[a-z0-9_-]+)(?:\/(?:apply|application))?$/i);
    if (job && !hash && trackingOnly(searchParams)) {
        return origin + job[1];
    }

    return undefined;
}

export function trackingOnly(params: URLSearchParams) {
    return [...params.keys()].every((key) => /^utm_(source|medium|campaign|term|content)$/i.test(key));
}

const identifier = /^(job_?id|gh_jid|currentJobId|jk|vjk|requisitionId|postingId|id)$/i;

export function stablePostingLink(url: string) {
    return !!url && !/\/(form|apply|application|jobs|search|careers)?$/i.test(url);
}

export function postingIdentity(link: string) {
    if (!link) {
        return { url: "", external: "" };
    }
    const u = new URL(link);
    if (u.protocol !== "https:" || u.username || u.password) {
        throw new Error("Invalid job link");
    }
    u.hash = "";
    for (const name of [...u.searchParams.keys()]) {
        if (!identifier.test(name)) {
            u.searchParams.delete(name);
        }
    }
    u.searchParams.sort();
    u.pathname = u.pathname.replace(/\/+$/, "");
    return { url: u.href, external: externalJob(u) };
}

// A form step may omit the posting ID. Only two known, different IDs disprove a continuation.
export function differentJobs(left: string, right: string) {
    return !!left && !!right && left !== right;
}

// A posting on a job board can lead to an application on a different site.
export function conflictingJob(page: URL, link?: string) {
    if (!link || !URL.canParse(link)) {
        return false;
    }
    const posting = new URL(link);
    return posting.origin === page.origin && differentJobs(externalJob(posting), externalJob(page));
}

export function externalJob(u: URL) {
    const host = u.hostname;
    const path = u.pathname.replace(/\/+$/, "");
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
        id =
            q.get("jobId") ??
            q.get("requisitionId") ??
            q.get("gh_jid") ??
            [...q].find(([name]) => /^(job_?id|requisitionId|postingId|gh_jid|currentJobId)$/i.test(name))?.[1];
    }
    if (id) {
        return host.replace(/^www\./, "") + "/" + id;
    }
    // Keep the same identity on the posting and its form, ignoring tracking parameters.
    if ([...q.keys()].some((name) => identifier.test(name))) {
        return "";
    }
    const route = applicationRoute(u.origin + path);
    return route && stablePostingLink(route) ? route : "";
}
