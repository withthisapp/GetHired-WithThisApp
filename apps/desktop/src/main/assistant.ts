/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import { compose, newVersion } from "@get-hired/career-profile/resume";
import { renderLetter, renderResume } from "./resume.ts";
import { restorableURL } from "@get-hired/browser-navigation/url";
import { createTracker } from "./tracker.ts";
import { memoryVersion } from "@get-hired/career-profile/answers";
import { localMapping, profileSuggestion, type FieldDecision, type Field, memoryTarget, semanticCandidate, automaticMemory, memoryAdvice, privacy, jobQuestion, fieldPolicy, savedForField, type Mapping, applicationHistory, type Application } from "@get-hired/career-application";
import { redact, type FlowPlan, type Result } from "@get-hired/agent-assistant";
import { type DecisionCache, addRows, applicationRequest, flowInput, planApplication, AssistantError, requestSchema, runAssistant, stale } from "@get-hired/agent-assistant/service";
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
    const guestLinks = new WeakMap<WebContents, { jobId: string; url: string }>();
    const plans = new WeakMap<WebContents, { document: string; cache: Map<string, FlowPlan> }>();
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
            function sourceChannel(referrer = "") {
                const params = new URL(url).searchParams;
                const origins = [referrer, ...["utm_source", "source", "ref", "lever-source", "gh_src"].map(k => params.get(k) ?? "")];
                return origins.map(s => /^(?:[\w-]+\.)*linkedin(?:\.com)?$/i.test(s) ? "LinkedIn" :
                    /^(?:[\w-]+\.)*indeed(?:\.com)?$/i.test(s) ? "Indeed" :
                    /^(?:[\w-]+\.)*github(?:\.com)?$/i.test(s) ? "GitHub" : undefined).find(Boolean);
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
                return { kind: "report", report: job.report, materials: { ...job, history: applicationHistory(currentProfile, job),
                    skills: currentProfile.tags.filter(t => job.report.selection.skills.includes(t.id)).map(t => t.name) } };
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
                let learned = 0, conflicts = 0, learnedDetails = false, changedDetails = false;
                if (learn && store.preferences().learn && scan.learned.length) {
                    const jobId = tracker.current(page)?.jobId ?? preparation.snapshot(page)?.posting?.id;
                    const job = jobId ? store.application(jobId) : undefined;
                    const details = store.readDetails();
                    for (const { field, value } of scan.learned as { field: Field; value: string }[]) {
                        const policy = fieldPolicy(field, matches.get(page)?.get(field.id));
                        const answers = store.answers();
                        const saved = savedForField(field, answers, job?.id, policy.mapping, job);
                        const scope = automaticMemory(field, policy, value, job, saved);
                        if (!scope) continue;
                        if (scope === policy.contact) {
                            if (!details[scope]?.trim()) {
                                details[scope] = value;
                                learnedDetails = true;
                            } else if (details[scope] !== value) changedDetails = true;
                            continue;
                        }
                        if (redact(value) !== value || redact(field.label) !== field.label) continue;
                        const target = memoryTarget(field, answers, scope, job?.id, job, policy.mapping);
                        if (!target) continue;
                        const status = store.rememberAnswer(target.previous?.question ?? field.label, value, false,
                            scope === "job" ? job?.id : undefined, { learn: true, company: target.company, condition: target.condition,
                                lifetime: memoryAdvice(field, policy.mapping).duration });
                        if (status === "conflict") conflicts++;
                        if (status === "saved") learned++;
                    }
                    if (learnedDetails) store.saveDetails(details);
                }
                const detected = sources.get(page);
                const channel = scan.fields.find((field: Field) => field.source)?.source ??
                    (detected?.url === url ? detected.source : sourceChannel());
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
                return { kind: "fields", ...scan, learned, conflicts, learnedDetails, changedDetails, history,
                    settings: { autoStart, autoNext, upload, reuse, learn } };
            }
            if (!["analyze", "refresh", "prepare"].includes(request.action)) {
                if (pending) throw new AssistantError("Wait for the current request to finish.");
                pending = controller;
            }
            const client = { key, signal: controller.signal, record: recordUsage, check };
            async function decide(input: ReturnType<typeof flowInput>, scope: string): Promise<FlowPlan> {
                const apiKey = await key();
                check();
                if (!apiKey) return { kind: "plan", action: input.candidate, prepare: false, answer: false, attach: input.upload,
                    local: true };
                const document = preparation.snapshot(page!)?.document;
                if (!document) throw new AssistantError(stale);
                const prior = plans.get(page!);
                const cache = prior?.document === document ? prior.cache : new Map<string, FlowPlan>();
                const fingerprint = JSON.stringify([url, scope, input]);
                const cached = cache.get(fingerprint);
                if (cached) return cached;
                const result = await pool.run({ label: "Plan application step", priority: 0, controller }, ticket =>
                    planApplication({ ...client, ...ticket, key: apiKey }, input));
                check();
                if (preparation.snapshot(page!)?.document !== document) throw new AssistantError(stale);
                if (cache.size >= 24) cache.clear();
                if (result.action === input.candidate) cache.set(fingerprint, result);
                plans.set(page!, { document, cache });
                return result;
            }
            if (request.action === "open") {
                const link = await inspectPage(page, { action: "entry" });
                check();
                const prior = guestLinks.get(page);
                const continuation = prior?.url === url && prior.jobId === request.jobId && link?.manual;
                if (!continuation && (!link?.posting || identify(host, redact(link.posting.description).slice(0, 16000)) !== request.jobId))
                    throw new AssistantError(stale);
                const input = flowInput(link.manual ? "continue_as_guest" : "open_application",
                    { platform: link.platform, link: link.label, job: true, title: link.posting?.title });
                const plan = await decide(input, request.jobId);
                if (plan.action !== input.candidate) throw new AssistantError("Check the application link and continue on the site.");
                const fresh = await inspectPage(page, { action: "entry" });
                check();
                if (fresh?.document !== link.document || fresh?.url !== link.url || fresh?.label !== link.label ||
                    fresh.posting?.description !== link.posting?.description) throw new AssistantError(stale);
                const detected = sources.get(page);
                const source = continuation && detected?.url === url ? detected.source : sourceChannel(link.referrer);
                if (source) sources.set(page, { url: fresh.url, source });
                else sources.delete(page);
                guestLinks.delete(page);
                if (link.platform === "Workday" && !link.manual) guestLinks.set(page, { jobId: request.jobId, url: link.url });
                void page.loadURL(fresh.url).catch(() => {});
                return { kind: "progress", count: 1 };
            }
            if (request.action === "plan" || request.action === "next") {
                const scan = await inspectPage(page, { action: "scan" });
                check();
                const next = request.action === "next";
                const prefs = store.preferences();
                if (!scan || (next ? !prefs.autoNext || scan.next !== request.id : scan.token !== request.token))
                    throw new AssistantError(stale);
                const input = flowInput(next ? "next_step" : "fill_fields", {
                    platform: scan.platform, progress: scan.progress, nextLabel: next ? scan.nextLabel : undefined, guest: scan.guest, final: scan.final,
                    fields: scan.fields, history: !!scan.add.length || scan.fields.some((f: Field) => !!f.section),
                    job: !next && request.job, upload: !next && !!scan.resume && prefs.upload,
                });
                const plan = await decide(input, scan.step);
                check();
                if (next) {
                    if (plan.action !== "next_step" || !store.preferences().autoNext || !await inspectPage(page, request))
                        throw new AssistantError("Review this step and continue manually.");
                    return { kind: "progress", count: 1 };
                }
                const current = await inspectPage(page, { action: "scan" });
                check();
                if (current?.token !== request.token) throw new AssistantError(stale);
                return plan;
            }
            const known = matches.get(page) ?? new Map<string, Mapping>();
            matches.set(page, known);
            const decisions = metadata.get(page) ?? new Map<string, FieldDecision>();
            metadata.set(page, decisions);
            const tools = {
                cache,
                mapping: (id: string) => known.get(id),
                inspectFields: async () => {
                    let current = await inspectPage(page, { action: "scan" });
                    if (request.action === "option" && current?.platform === "Workday") {
                        const source = current.fields.find((f: Field) => f.id === request.id);
                        if (source?.custom && !source.options.length && localMapping(source) === "source") {
                            check();
                            if (!await inspectPage(page, { action: "focusMenu", id: source.id })) return null;
                            check();
                            current = await inspectPage(page, { action: "scan" });
                        }
                    }
                    if (request.action !== "match" && current) for (const field of current.fields) field.decision = decisions.get(field.id);
                    return current;
                },
                readJob: () => inspectPage(page, { action: "job" }),
            };
            const record = tracker.current(page);
            async function write(field: Field, value: string) {
                const policy = fieldPolicy(field, known.get(field.id));
                const eligible = record && !field.section && !policy.contact && !policy.manual && !privacy(field) &&
                    !policy.skill && (policy.mapping === "question" || policy.mapping === "preference" || policy.mapping === "fact" ||
                    policy.mapping === "temporaryPreference" || policy.mapping === "jobPreference" || policy.mapping === "companyPreference" ||
                    field.kind === "textarea" || jobQuestion(field.label) ||
                    !!savedForField(field, store.answers(), record.jobId, policy.mapping));
                const capture = eligible ? { record: record.id, question: redact(field.label) } : undefined;
                // Greenhouse's React menus ignore synthetic keyboard events.
                // Only open a verified live, empty menu, then re-scan before choosing.
                if (field.custom && host.endsWith(".greenhouse.io") && !field.options.length &&
                    await inspectPage(page!, { action: "focusMenu", id: field.id })) {
                    check();
                    page!.focus();
                    page!.sendInputEvent({ type: "keyDown", keyCode: "Down" });
                    page!.sendInputEvent({ type: "keyUp", keyCode: "Down" });
                    await new Promise(resolve => setTimeout(resolve, 180));
                    check();
                }
                const ok = await inspectPage(page!, { action: "fill", id: field.id, value, capture });
                if (ok && capture) store.tracker.answer(capture.record, { question: capture.question, answer: redact(value) });
                return ok;
            }
            if (request.action === "letter") {
                const mode = store.readDetails().letter;
                const current = async () => {
                    const slots = (await tools.inspectFields())?.fields.filter((f: Field) => f.letter);
                    check();
                    return slots?.length === 1 && slots[0].id === request.id && store.readDetails().letter === mode &&
                        store.application(request.jobId)?.report.selection.revision === store.revision();
                };
                if (!mode || mode === "skip" || !await current()) throw new AssistantError(stale);
                const draft = await preparation.answer(request.jobId, "Cover Letter", 2400);
                check();
                if (draft.kind !== "answer" || draft.text.length > 2400) throw new AssistantError("Review the cover letter before attaching.");
                if (mode === "preview" && request.reviewed === undefined) return draft;
                if (request.reviewed !== undefined && draft.text !== request.reviewed) throw new AssistantError(stale);
                const details = store.readDetails();
                const pdf = await renderLetter(draft.text, details.fullName || [details.firstName, details.lastName].filter(Boolean).join(" "));
                if (!await current()) throw new AssistantError(stale);
                if (!await inspectPage(page, {
                    action: "upload", letter: true, id: request.id, pdf: pdf.toString("base64"),
                })) throw new AssistantError("Could not verify the cover letter. Check the attachment on the site.");
                if (record?.jobId === request.jobId) store.tracker.answer(record.id, { question: "Cover Letter", draft: draft.text });
                return { kind: "progress", count: 1 };
            }
            if (request.action === "upload") {
                const prefs = store.preferences();
                if (!prefs.upload || (await tools.inspectFields())?.resume !== request.id) throw new AssistantError(stale);
                check();
                const profile = snapshot();
                const selection = request.jobId ? store.application(request.jobId)?.report.selection : newVersion(profile, prefs);
                if (!selection || selection.revision !== revision) throw new AssistantError(stale);
                const data = compose(selection, profile, store.readDetails());
                const pdf = await renderResume(parent, data, selection.name, "preview");
                check();
                if ("error" in pdf) throw new AssistantError(pdf.error);
                if (!("bytes" in pdf) || !store.preferences().upload || !await inspectPage(page, {
                    action: "upload", id: request.id, pdf: Buffer.from(pdf.bytes).toString("base64"),
                })) throw new AssistantError("Could not verify the resume. Check the attachment on the site.");
                if (record) store.tracker.attach(record.id, pdf.bytes, selection.design?.template ?? selection.name,
                    JSON.stringify({ ...data, skills: [...data.skills] }));
                return { kind: "progress", count: 1 };
            }
            if (request.action === "batch" || request.action === "add") {
                const job = request.jobId ? store.application(request.jobId) : undefined;
                if (request.jobId && !job) throw new AssistantError(stale);
                revision = job?.report.selection.revision ?? store.revision();
                let count = 0;
                if (request.action === "batch") {
                    for (const value of request.values) {
                        check();
                        if (value.profile) {
                            const live = (await tools.inspectFields())?.fields.find((f: Field) => f.id === value.id);
                            check();
                            if (!live || !store.preferences().reuse || value.memory || record?.jobId && job?.id !== record.jobId ||
                                (live.decision?.context && live.decision.context.job !== job?.id) ||
                                savedForField(live, store.answers(), job?.id, known.get(live.id), job)) continue;
                            const rule = profileSuggestion(live, store.readDetails(), job);
                            if (rule?.value && rule.value === value.value && await write(live, rule.value)) count++;
                            continue;
                        }
                        const fill = { action: "fill" as const, id: value.id, value: value.value };
                        const result = await runAssistant(client, fill, {
                            ...tools,
                            fillField: async field => {
                                const policy = fieldPolicy(field, known.get(field.id));
                                const saved = savedForField(field, store.answers(), job?.id, policy.mapping, job);
                                if (value.memory !== (saved && memoryVersion(saved))) return false;
                                return policy.canBatch(value.value, saved, undefined, store.preferences().reuse) && write(field, value.value);
                            },
                        }, snapshot).catch(() => undefined);
                        if (result?.kind === "filled") count++;
                    }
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
                    return { details: Object.keys(store.readDetails()).length > 0,
                        history: roles.some(e => e.end === "present"),
                        calculation: !!roles.length && roles.every(e => !!e.start && !!e.end),
                        evidence: profile.facts.some(f => f.status === "confirmed") };
                },
                savedQuestions: () => store.preferences().reuse ? store.answers().filter(semanticCandidate)
                    .map(({ id, question }) => ({ id, question })) : [],
                fillField: request.action === "fill" ? async field => {
                    const { remember, jobId, id, value } = request;
                    const policy = fieldPolicy(field, known.get(id));
                    const job = jobId ? store.application(jobId) : undefined;
                    if (remember && (!policy.canSave(remember, value, jobId, job) || jobId && !job)) throw new AssistantError(stale);
                    const target = remember && remember !== policy.contact ?
                        memoryTarget(field, store.answers(), remember, jobId, job, policy.mapping) : undefined;
                    const contact = remember && remember === policy.contact ? remember : undefined;
                    const canReplaceContact = () => {
                        if (!contact) return true;
                        const original = store.readDetails()[contact] ?? "";
                        return original === value.trim() || original === (request.replace ?? "");
                    };
                    if (!canReplaceContact()) throw new AssistantError("Check My details before replacing this value.");
                    const expected = target?.previous ? memoryVersion(target.previous) : "";
                    if (remember && remember !== policy.contact && (!target || (request.replace ?? "") !== expected))
                        throw new AssistantError("Check the saved answer before replacing it.");
                    // Never send storage policy or other answers to the remote document.
                    const ok = await write(field, value);
                    if (!ok || !remember) return ok;
                    try {
                        if (contact) {
                            if (!canReplaceContact()) throw new AssistantError(stale);
                            store.saveDetails({ ...store.readDetails(), [contact]: value.trim() });
                        } else if (target) store.rememberAnswer(target.previous?.question ?? field.label, value, policy.review,
                            remember === "job" ? jobId : undefined, { company: target.company, condition: target.condition,
                                lifetime: request.lifetime, expected });
                    } catch { saveFailed = true; }
                    return true;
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
            return { kind: "error", message: error instanceof AssistantError ? error.message :
                "Could not read the page or validate the response. Try again." };
        } finally {
            if (pending === controller) pending = undefined;
        }
    }
    return { run, cancel, track: tracker.track };
}
