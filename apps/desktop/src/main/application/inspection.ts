/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Inspection
 */

import type { WebContents } from "electron";
import type { Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import type { CareerProfile } from "@get-hired/career-profile";
import {
    applicationHistory,
    letterField,
    type Field,
    type Application,
    type Posting,
    type Mapping,
    type FieldDecision,
} from "@get-hired/career-application";
import { applicationRoute } from "@get-hired/career-application/route";
import type { Preparation } from "../preparation.ts";
import type { createTracker } from "../tracker.ts";
import { inspectPage } from "../page.ts";
import { applicationSite, detect, recoverPosting } from "../postings.ts";
import { learnSiteChanges } from "./memory.ts";
import { sourceChannel } from "./navigation.ts";
type Store = ReturnType<typeof openCareerStore>;
export function keepSource(store: Store, job: Application, source?: string) {
    if (!job.channel && (source === "LinkedIn" || source === "Indeed" || source === "GitHub")) {
        return store.saveApplication({ ...job, channel: source });
    }
    return job;
}
export function createInspection(preparation: Preparation, tracker: Pick<ReturnType<typeof createTracker>, "current">) {
    // Field IDs belong to inspected DOM nodes and change with their fingerprints.
    const matches = new WeakMap<WebContents, Map<string, Mapping>>();

    const metadata = new WeakMap<WebContents, Map<string, FieldDecision>>();
    const postings = new WeakMap<WebContents, Posting>();
    const lookups = new WeakMap<WebContents, { document: string; url: string; result: Promise<Posting | undefined> }>();
    const sources = new WeakMap<WebContents, { url: string; source: string }>();

    interface Context {
        page: WebContents;
        store: Store;
        url: string;
        check(): void;
    }
    async function context(
        { page, store, url, check }: Context,
        version: number | undefined,
        automatic: boolean,
    ): Promise<Result> {
        const observed = preparation.snapshot(page);
        if (version && version !== observed?.version) {
            throw new AssistantError(stale);
        }
        let posting = version ? observed?.posting : await detect(page);
        check();
        const route = applicationRoute(url);
        const previous = postings.get(page);
        const accountGate =
            (observed?.kind === "sign-in" || observed?.kind === "register" || observed?.kind === "verify") &&
            /\/apply(?:\/applyManually)?\/?$/.test(new URL(url).pathname);
        if (posting && route) {
            postings.set(page, posting);
        } else if (!route || observed?.kind === "submitted") {
            postings.delete(page);
        } else if (accountGate || observed?.kind === "application" || observed?.kind === "step") {
            if (previous && applicationRoute(previous.url) === route) {
                posting = previous;
            } else if (new URL(url).pathname.replace(/\/+$/, "") !== new URL(route).pathname) {
                posting = store.postingForForm(route);
                if (!posting && observed.kind === "application" && !observed.frame) {
                    let lookup = lookups.get(page);
                    if (lookup?.document !== observed.document || lookup.url !== url) {
                        lookup = {
                            document: observed.document,
                            url,
                            result: recoverPosting(page, route, url).catch(() => undefined),
                        };
                        lookups.set(page, lookup);
                    }
                    posting = await lookup.result;
                    check();
                    if (preparation.snapshot(page)?.document !== observed.document) {
                        throw new AssistantError(stale);
                    }
                    if (posting) {
                        postings.set(page, posting);
                    }
                }
            }
        }
        return {
            kind: "context",
            posting,
            entry: observed?.entry,
            // Never authorize an inherited job selection or an unrelated embedded frame.
            automaticJobId:
                !observed?.frame && applicationSite(url) && store.preferences().applyOnOpen ? posting?.id : undefined,
            automatic,
            jobs: store.applications(),
            revision: store.revision(),
        };
    }

    async function fields({ page, store, url, check }: Context, snapshot: () => CareerProfile): Promise<Result> {
        const { learn, applyOnOpen, autoStart, autoNext, upload, reuse } = store.preferences();
        const scan = await inspectPage(page, { action: "scan", learn: !!learn });
        check();
        if (!scan) {
            throw new AssistantError(stale);
        }
        const decisions = metadata.get(page);
        for (const f of [...scan.fields, ...scan.learned.map((item: { field: Field }) => item.field)]) {
            f.decision = decisions?.get(f.id);
            if (letterField(f)) {
                f.letter = true;
            }
        }
        const learning = learnSiteChanges(
            store,
            learn ? scan.learned : [],
            matches.get(page),
            tracker.current(page)?.jobId ?? preparation.snapshot(page)?.posting?.id,
        );
        const detected = sources.get(page);
        const channel =
            scan.fields.find((field: Field) => field.source)?.source ??
            (detected?.url === url ? detected.source : sourceChannel(url));
        if (channel) {
            sources.set(page, { url, source: channel });
            for (const field of scan.fields) {
                field.source ??= channel;
            }
        }
        const bound = tracker.current(page)?.jobId;
        if (bound && channel && learn) {
            const job = store.application(bound);
            if (job) {
                keepSource(store, job, channel);
            }
        }
        const history = scan.add.length || scan.fields.length ? applicationHistory(snapshot()) : undefined;
        return {
            kind: "fields",
            ...scan,
            ...learning,
            history,
            settings: { applyOnOpen, autoStart, autoNext, upload, reuse, learn },
        };
    }

    function fieldState(page: WebContents) {
        const known = matches.get(page) ?? new Map<string, Mapping>();
        matches.set(page, known);
        const decisions = metadata.get(page) ?? new Map<string, FieldDecision>();
        metadata.set(page, decisions);
        return { known, decisions };
    }
    return { sources, context, fields, fieldState };
}
