/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Observer
 */

import type { Posting } from "@get-hired/career-application";
import type { PageContext } from "@get-hired/browser-core";
import type { WebContents } from "electron";
import { accountScope } from "./accounts.ts";
import { inspectPage } from "./page.ts";
import { postingFor, supported } from "./postings.ts";

type Loaded = { tab: number; contents: WebContents };
type Snapshot = PageContext & { entry?: boolean; frame?: string; signedIn: boolean; posting?: Posting };
type Entry = {
    url: string;
    tab?: number | undefined;
    snapshot?: Snapshot | undefined;
    reading: boolean;
    attempted: Set<string>;
    id?: string | undefined;
    next: number;
};

// Only the active document and opted-in loaded job tabs are sampled. Each
// WebContents gets one independent read, even when both consumers need it.
export function observePages(
    active: () => WebContents | undefined,
    loaded: () => Loaded[],
    publish: (contents: WebContents, url: string, page: Snapshot) => void,
    stable: (posting: Posting, page: WebContents) => boolean,
    changed: () => void,
    canSample: () => boolean,
    recordEdit?: (edit: { record: string; question: string; answer: string }) => void,
) {
    const entries = new Map<WebContents, Entry>();
    const observed = new Map<number, Entry>();
    let version = 0;

    async function sample(contents: WebContents, entry: Entry) {
        entry.reading = true;
        const { url, tab } = entry;
        const checkPosting = tab !== undefined && Date.now() >= entry.next;
        try {
            const raw = await inspectPage(contents, { action: "observe", force: !entry.snapshot || checkPosting });
            if (
                !raw ||
                !canSample() ||
                entries.get(contents) !== entry ||
                contents.isDestroyed() ||
                contents.isLoadingMainFrame() ||
                contents.getURL() !== url
            ) {
                return;
            }
            if (raw !== "unchanged") {
                if (entry.snapshot && raw.document !== entry.snapshot.document) {
                    entry.id = undefined;
                    entry.attempted.clear();
                    if (tab !== undefined) {
                        changed();
                    }
                }
                const { changes, ...metadata } = raw;
                for (const edit of changes ?? []) {
                    recordEdit?.(edit);
                }
                entry.snapshot = {
                    ...metadata,
                    scope: accountScope(url),
                    version: ++version,
                    posting: postingFor(new URL(url).hostname, raw.posting, url),
                };
            }
            const page = entry.snapshot;
            if (!page) {
                return;
            }
            if (active() === contents) {
                publish(contents, url, page);
            }
            if (tab === undefined) {
                return;
            }
            const post = page.posting;
            if (entry.id !== post?.id) {
                entry.id = post?.id;
                entry.next = Date.now() + 1900;
                changed();
            } else if (checkPosting) {
                entry.next = Date.now() + 1900;
                // An opt-out or a new popup can remove a tab while the read is in flight.
                if (
                    post &&
                    !entry.attempted.has(post.id) &&
                    entry.attempted.size < 3 &&
                    loaded().some((item) => item.contents === contents && item.tab === tab) &&
                    stable(post, contents)
                ) {
                    entry.attempted.add(post.id);
                }
            }
        } catch {
            if (entries.get(contents) !== entry) {
                return;
            }
            entry.snapshot = undefined;
            if (entry.id) {
                entry.id = undefined;
                changed();
            }
        } finally {
            entry.reading = false;
        }
    }

    function tick() {
        if (!canSample()) {
            return;
        }
        const targets = new Map<WebContents, number | undefined>();
        for (const { tab, contents } of loaded()) {
            const url = contents.getURL();
            if (url.startsWith("https:") && supported.test(new URL(url).hostname)) {
                targets.set(contents, tab);
            }
        }
        const current = active();
        if (
            current &&
            !current.isDestroyed() &&
            !current.isLoadingMainFrame() &&
            current.getURL().startsWith("https:") &&
            !targets.has(current)
        ) {
            targets.set(current, undefined);
        }
        for (const [contents, entry] of entries) {
            if (targets.has(contents) && targets.get(contents) === entry.tab && contents.getURL() === entry.url) {
                continue;
            }
            entries.delete(contents);
            if (entry.tab !== undefined) {
                observed.delete(entry.tab);
                changed();
            }
        }
        for (const [contents, tab] of targets) {
            let entry = entries.get(contents);
            if (!entry) {
                entry = { tab, url: contents.getURL(), attempted: new Set(), reading: false, next: 0 };
                entries.set(contents, entry);
                if (tab !== undefined) {
                    observed.set(tab, entry);
                }
            }
            if (!entry.reading && (contents === current || Date.now() >= entry.next)) {
                void sample(contents, entry);
            }
        }
    }

    const timer = setInterval(tick, 700);
    return {
        observed,
        snapshot(contents: WebContents) {
            const entry = entries.get(contents);
            return entry && !contents.isDestroyed() && !contents.isLoadingMainFrame() && entry.url === contents.getURL()
                ? entry.snapshot
                : undefined;
        },
        close() {
            clearInterval(timer);
            entries.clear();
            observed.clear();
        },
    };
}
