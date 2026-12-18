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
    const { protocol, origin, hostname, pathname } = new URL(link);
    if (protocol !== "https:") {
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

    return undefined;
}
