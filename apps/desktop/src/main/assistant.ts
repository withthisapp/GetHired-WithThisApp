/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import { learnSiteChanges, planSave } from "./application/memory.ts";
import { createNavigation, sourceChannel } from "./application/navigation.ts";
import { attachDocument } from "./application/attachments.ts";
import { restorableURL } from "@get-hired/browser-navigation/url";
import { createTracker } from "./tracker.ts";
import { fieldTools } from "./application/writing.ts";
import { type FieldDecision, type Field, semanticCandidate, type Mapping, applicationHistory, type Application } from "@get-hired/career-application";
import { redact, type Result } from "@get-hired/agent-assistant";
import { type DecisionCache, addRows, applicationRequest, AssistantError, requestSchema, runAssistant, stale } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { Pool, Ticket } from "./pool.ts";
import type { Preparation } from "./preparation.ts";
import type { openCareerStore } from "@get-hired/career-storage";
import type { BrowserWindow, WebContents } from "electron";
import { inspectPage } from "./page.ts";
import { detect, identify, supported } from "./postings.ts";

export function createAssistant(active: () => WebContents | undefined, key: () => Promise<string | undefined>,
    career: () => ReturnType<typeof openCareerStore>, recordUsage: (event: UsageEvent) => void, pool: Pool, preparation: Preparation, parent: BrowserWindow) {
    // Field IDs belong to inspected DOM nodes and change with their fingerprints.
    const tracker = createTracker(active, career, preparation, parent);
    const matches = new WeakMap<WebContents, Map<string, Mapping>>();
    const cache: DecisionCache = new Map();
    const metadata = new WeakMap<WebContents, Map<string, FieldDecision>>();
    const sources = new WeakMap<WebContents, { url: string; source: string }>();
    const navigate = createNavigation(pool, preparation, key, recordUsage, sources);
    let pending: AbortController | undefined;
    function cancel() {
        pending?.abort();
        pending = undefined;
    }
    async function run(raw: unknown): Promise<Result> {
        const local = applicationRequest.safeParse(raw);
        const parsed = local.success ? local : requestSchema.safeParse(raw);
        const page = active();
        if (!parsed.success || !page || page.isDestroyed()) return { kind: "error", message: stale };
        const request = parsed.data;
        const url = page.getURL();
        const controller = new AbortController();
        let revision: number | undefined;
        function snapshot() {
            const profile = career().read();
            revision = profile.revision;
            return profile;
        }
        const check = () => {
            if (controller.signal.aborted || active() !== page || page.isDestroyed() || page.getURL() !== url || page.isLoadingMainFrame()) {
                throw new AssistantError(stale);
            }
            if (revision !== undefined && career().revision() !== revision) {
                throw new AssistantError("Profile changed. Run the request again.");
            }
        };
        try {
            // Background scans may overlap a foreground action, but cannot replace its cancellation handle.
            check();
            const store = career();
            const host = new URL(url).hostname;
            const automatic = () => supported.test(host) && store.preferences().prepare;
            if (request.action === "detect") {
                const observed = preparation.snapshot(page);
                if (request.version && request.version !== observed?.version) throw new AssistantError(stale);
                const posting = request.version ? observed?.posting : await detect(page);
                check();
                return { kind: "context", posting, entry: observed?.entry, automatic: automatic(), jobs: store.applications(), revision: store.revision() };
            }
            function keepSource(job: Application, source?: string) {
                if (!job.channel && (source === "LinkedIn" || source === "Indeed" || source === "GitHub")) {
                    return store.saveApplication({ ...job, channel: source });
                }
                return job;
            }
            function materials(job?: Application): Result {
                check();
                if (!job || job.report.selection.revision !== store.revision()) throw new AssistantError("Reopen the job to prepare a current application.");
                const currentProfile = snapshot();
                return {
                    kind: "report", report: job.report, materials: {
                        ...job, history: applicationHistory(currentProfile, job),
                        skills: currentProfile.tags.filter(t => job.report.selection.skills.includes(t.id)).map(t => t.name)
                    }
                };
            }
            if (request.action === "load") {
                const job = store.application(request.jobId);
                const posting = !job && store.posting(request.jobId);
                return posting ? { kind: "expired", posting } : materials(job);
            }
            if (request.action === "scan") {
                const { learn, autoStart, autoNext, upload, reuse } = store.preferences();
                const scan = await inspectPage(page, { action: "scan", learn: !!learn });
                check();
                if (!scan) throw new AssistantError(stale);
                const decisions = metadata.get(page);
                for (const f of [...scan.fields, ...scan.learned.map((item: { field: Field }) => item.field)])
                    f.decision = decisions?.get(f.id);
                const learning = learnSiteChanges(store, learn ? scan.learned : [], matches.get(page),
                    tracker.current(page)?.jobId ?? preparation.snapshot(page)?.posting?.id);
                const detected = sources.get(page);
                const channel = scan.fields.find((field: Field) => field.source)?.source ??
                    (detected?.url === url ? detected.source : sourceChannel(url));
                if (channel) {
                    sources.set(page, { url, source: channel });
                    for (const field of scan.fields) field.source ??= channel;
                }
                const bound = tracker.current(page)?.jobId;
                if (bound && channel && learn) {
                    const job = store.application(bound);
                    if (job) keepSource(job, channel);
                }
                const history = scan.add.length || scan.fields.length ?
                    applicationHistory(snapshot()) : undefined;
                return {
                    kind: "fields", ...scan, ...learning, history,
                    settings: { autoStart, autoNext, upload, reuse, learn }
                };
            }
            if (!["analyze", "refresh", "prepare"].includes(request.action)) {
                if (pending) throw new AssistantError("Wait for the current request to finish.");
                pending = controller;
            }
            const client = { key, signal: controller.signal, record: recordUsage, check };
            if (request.action === "open" || request.action === "plan" || request.action === "next")
                return await navigate(request, page, store, controller, check);
            const known = matches.get(page) ?? new Map<string, Mapping>();
            matches.set(page, known);
            const decisions = metadata.get(page) ?? new Map<string, FieldDecision>();
            metadata.set(page, decisions);
            const record = tracker.current(page);
            const { tools, write, fillBatch } = fieldTools(request, { page, store, record, check, known, decisions, cache });
            if (request.action === "letter" || request.action === "upload")
                return await attachDocument(request, { page, parent, store, preparation, record, check, snapshot });
            if (request.action === "batch" || request.action === "add") {
                const job = request.jobId ? store.application(request.jobId) : undefined;
                if (request.jobId && !job) throw new AssistantError(stale);
                revision = job?.report.selection.revision ?? store.revision();
                let count = 0;
                if (request.action === "batch") {
                    count = await fillBatch(request.values, job, client, snapshot);
                } else {
                    const available = snapshot().experiences.filter(e => e.kind === request.section).length;
                    count = await addRows(client, tools, request, available,
                        () => inspectPage(page, { action: "add", id: request.id, section: request.section }));
                }
                return { kind: "progress", count };
            }
            if (request.action === "forget") {
                preparation.forget(request.jobId);
                return { kind: "forgotten" };
            }
            if (request.action === "prepare" || request.action === "refresh" || request.action === "analyze") {
                const posting = request.action === "refresh" ? store.posting(request.jobId) : await detect(page);
                check();
                if (request.action === "refresh" && !posting) throw new AssistantError(stale);
                if (request.action === "prepare" && (!automatic() || !posting || posting.id !== request.jobId)) {
                    throw new AssistantError(stale);
                }
                const description = request.action === "analyze" ? redact(request.text).slice(0, 16000) : posting!.description;
                const source = request.action === "analyze" ? request.source : undefined;
                const id = request.action === "refresh" ? request.jobId : identify(source?.host ?? host, description);
                const job = posting?.id === id ? posting : { id, description, host, title: "Application", employer: "", ...source, url: restorableURL(source?.url) };
                if (pending === controller) pending = undefined;
                const prepared = await preparation.prepare(job, request.action === "prepare");
                if (record?.jobId === prepared.id) store.tracker.saveReport(record.id, prepared.report);
                const detected = sources.get(page);
                return materials(store.preferences().learn && detected?.url === url ? keepSource(prepared, detected.source) : prepared);
            }
            let saveFailed = false;
            const execute = (ticket?: Ticket) => runAssistant({ ...client, ...ticket }, request, {
                job: request.action === "match" && request.jobId ? store.application(request.jobId) : undefined,
                answerContext: redact(store.preferences().answerContext?.trim() ?? ""),
                answer: request.action === "draft" && request.jobId ?
                    (label, limit) => preparation.answer(request.jobId!, redact(label), limit) : undefined,
                recordDraft: record && request.action === "draft" && record.jobId === request.jobId ?
                    (label, draft) => store.tracker.answer(record.id, { question: redact(label), draft }) : undefined,
                ...tools,
                preferences: () => store.preferences().reuse ? store.readDetails() : undefined,
                availableSources: () => {
                    const profile = snapshot();
                    const roles = profile.experiences.filter(e => e.kind === "work");
                    return {
                        details: Object.keys(store.readDetails()).length > 0,
                        history: roles.some(e => e.end === "present"),
                        calculation: !!roles.length && roles.every(e => !!e.start && !!e.end),
                        evidence: profile.facts.some(f => f.status === "confirmed")
                    };
                },
                savedQuestions: () => store.preferences().reuse ? store.answers().filter(semanticCandidate)
                    .map(({ id, question }) => ({ id, question })) : [],
                fillField: request.action === "fill" ? async field => {
                    const commit = planSave(store, field, known.get(field.id), request, record?.jobId);
                    const ok = await write(field, request.value);
                    if (ok && commit) {
                        try { check(); commit(); }
                        catch { saveFailed = true; }
                    }
                    return ok;
                } : undefined,
            }, snapshot);
            if (request.action === "match" || request.action === "option" || (request.action === "draft" && !request.jobId)) {
                const label = request.action === "match" ? "Match form fields" : request.action === "option" ? "Suggest option" : "Draft answer";
                const result = await pool.run({ label, priority: 0, controller }, execute);
                check();
                if (result.kind === "matches") {
                    for (const [id, item] of Object.entries(result.decisions ?? {})) decisions.set(id, item);
                    for (const [id, match] of Object.entries(result.matches)) known.set(id, match);
                }
                return result;
            }
            const result = await execute();
            return result.kind === "filled" && saveFailed ? { ...result, saveFailed } : result;
        } catch (error) {
            return {
                kind: "error", message: error instanceof AssistantError ? error.message :
                    "Could not read the page or validate the response. Try again."
            };
        } finally {
            if (pending === controller) pending = undefined;
        }
    }
    return { run, cancel, track: tracker.track };
}
