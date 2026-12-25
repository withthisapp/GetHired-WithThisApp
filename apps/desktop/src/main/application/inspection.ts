/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Inspection
 */

import type { WebContents } from "electron";
import { redact, type Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";
import type { CareerProfile } from "@get-hired/career-profile";
import {
    applicationHistory,
    documentCandidate,
    documentTarget,
    documentSlot,
    matchesTarget,
    type DocumentDecision,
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
import { formMemory, learnSiteChanges, postingForMemory } from "./memory.ts";

export function sourceChannel(url: string, referrer = "") {
    const params = new URL(url).searchParams;
    const origins = [
        referrer,
        ...["utm_source", "source", "ref", "lever-source", "gh_src"].map((k) => params.get(k) ?? ""),
    ];
    return origins
        .map((s) => {
            if (/^(?:[\w-]+\.)*linkedin(?:\.com)?$/i.test(s)) {
                return "LinkedIn";
            }
            if (/^(?:[\w-]+\.)*indeed(?:\.com)?$/i.test(s)) {
                return "Indeed";
            }
            if (/^(?:[\w-]+\.)*github(?:\.com)?$/i.test(s)) {
                return "GitHub";
            }
            return undefined;
        })
        .find(Boolean);
}

type Store = ReturnType<typeof openCareerStore>;
export function keepSource(store: Store, job: Application, source?: string) {
    if (!job.channel && (source === "LinkedIn" || source === "Indeed" || source === "GitHub")) {
        return store.saveApplication({ ...job, channel: source });
    }
    return job;
}
export function createInspection(preparation: Preparation, tracker: Pick<ReturnType<typeof createTracker>, "current">) {
    // Release all mappings when the tab starts a new document.
    const sessions = new WeakMap<
        WebContents,
        {
            document: string | undefined;
            url: string;
            reusable: Set<string>;
            documents: Map<string, DocumentDecision>;
            known: Map<string, Mapping>;
            choices: Map<string, { key: string; value: string; revision: number; details: string }>;
            decisions: Map<string, FieldDecision>;
            memory: ReturnType<typeof formMemory>;
        }
    >();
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
                if (!posting && !accountGate && !observed.frame) {
                    let lookup = lookups.get(page);
                    if (lookup?.document !== observed.document || lookup.url !== url) {
                        lookup = {
                            document: observed.document,
                            url,
                            result: recoverPosting(page, url).catch(() => undefined),
                        };
                        lookups.set(page, lookup);
                    }
                    posting = await lookup.result;
                    check();
                    const current = preparation.snapshot(page);
                    if (current?.document !== observed.document || current.kind !== observed.kind || current.frame) {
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
        const binding = tracker.current(page)?.jobId;
        const { memory, decisions, known, posting, classify, reusable } = fieldState(page);
        const jobId = binding ?? posting?.id;
        const memoryPosting = postingForMemory(store, jobId, posting);
        function restore(field: Field) {
            field.decision = decisions.get(field.id);
            classify(field);
            return memory.restore(field, scan, jobId);
        }
        reusable.clear();
        const cached = jobId && store.application(jobId)?.letter;
        if (cached && cached.context === redact(store.preferences().answerContext?.trim() ?? "")) {
            const eligible = scan.fields.filter(
                (field: Field) => documentCandidate(field) && matchesTarget(documentTarget(field), cached.target),
            );
            if (eligible.length === 1) {
                classify(eligible[0], { purpose: "letter", characters: cached.target.limit });
                reusable.add(eligible[0].id);
            }
        }
        memory.observe(scan.fields, scan);
        scan.fields.forEach(restore);
        const resume = documentSlot(scan.fields, "resume");
        const resumeIndex = resume ? scan.fields.indexOf(resume) : undefined;
        if (resume) {
            scan.fields.splice(resumeIndex, 1);
        }
        const edits = learn
            ? scan.learned.map((edit: { field: Field; value: string }) => ({
                  ...edit,
                  origin: restore(edit.field),
              }))
            : [];
        const learning = learnSiteChanges(store, edits, known, memoryPosting);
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
        if (binding && channel && learn) {
            const job = store.application(binding);
            if (job) {
                keepSource(store, job, channel);
            }
        }
        const history = scan.add.length || scan.fields.length ? applicationHistory(snapshot()) : undefined;
        return {
            kind: "fields",
            ...scan,
            ...(resume && { resume: resume.id, resumeIndex, resumeRequired: !!resume.required }),
            ...learning,
            memoryJob: memoryPosting
                ? { id: memoryPosting.id, employer: memoryPosting.employer, location: memoryPosting.location }
                : undefined,
            history,
            settings: { applyOnOpen, autoStart, autoNext, upload, reuse, learn },
        };
    }

    function fieldState(page: WebContents) {
        const document = preparation.snapshot(page)?.document;
        const url = page.getURL();
        let state = sessions.get(page);
        if (!state || state.document !== document || state.url !== url) {
            state = {
                document,
                url,
                reusable: new Set(),
                documents: new Map(),
                known: new Map(),
                choices: new Map(),
                decisions: new Map(),
                memory: formMemory(),
            };
            sessions.set(page, state);
        }
        const posting = postings.get(page);
        const route = applicationRoute(page.getURL());
        const { documents } = state;
        function classify(field: Field, decision?: DocumentDecision) {
            if (!documentCandidate(field)) {
                return false;
            }
            const key = JSON.stringify(documentTarget(field));
            if (decision) {
                documents.set(key, decision);
            }
            const known = documents.get(key);
            if (!known) {
                return true;
            }
            field.purpose = known.purpose;
            if (known.purpose === "manual") {
                field.siteOnly = true;
            }
            if (known.characters && known.purpose === "letter") {
                field.characterBound = known.characters;
            }
            return false;
        }
        return {
            classify,
            ...state,
            posting:
                preparation.snapshot(page)?.posting ??
                (route && applicationRoute(posting?.url) === route ? posting : undefined),
        };
    }
    return { sources, context, fields, fieldState };
}
