/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import { fieldPolicy, savedForField, type Mapping, applicationHistory, type Application } from "@get-hired/career-application";
import { redact, type Result } from "@get-hired/agent-assistant";
import { addRows, applicationRequest, AssistantError, requestSchema, runAssistant, stale } from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { Pool, Ticket } from "./pool.ts";
import type { Preparation } from "./preparation.ts";
import type { openCareerStore } from "@get-hired/career-storage";
import { createTracker } from "./tracker.ts";
import type { BrowserWindow, WebContents } from "electron";
import { inspectPage } from "./page.ts";
import { detect, identify, supported } from "./postings.ts";

export function createAssistant(active: () => WebContents | undefined, key: () => Promise<string | undefined>,
    career: () => ReturnType<typeof openCareerStore>, record: (event: UsageEvent) => void, pool: Pool, preparation: Preparation, parent: BrowserWindow) {
    const tracker = createTracker(active, career, preparation, parent);
    // Field IDs belong to inspected DOM nodes and change with their fingerprints.
    const matches = new WeakMap<WebContents, Map<string, Mapping>>();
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
                return { kind: "context", posting, automatic: automatic(), jobs: store.applications(), revision: store.revision() };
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
            if (request.action !== "scan") {
                if (pending) throw new AssistantError("Wait for the current request to finish.");
                pending = controller;
            }
            const client = { key, signal: controller.signal, record, check };
            const known = matches.get(page) ?? new Map<string, Mapping>();
            matches.set(page, known);
            const tools = {
                mapping: (id: string) => known.get(id),
                inspectFields: () => inspectPage(page, { action: "scan" }),
                readJob: () => inspectPage(page, { action: "job" }),
            };
            if (request.action === "batch" || request.action === "add") {
                const job = store.application(request.jobId);
                if (!job) throw new AssistantError(stale);
                revision = job.report.selection.revision;
                let count = 0;
                if (request.action === "batch") {
                    const answers = store.answers();
                    for (const value of request.values) {
                        check();
                        const fill = { action: "fill" as const, ...value };
                        const result = await runAssistant(client, fill, {
                            ...tools,
                            fillField: async field => {
                                const policy = fieldPolicy(field, known.get(field.id));
                                const saved = savedForField(field, answers, job.id, policy.mapping);
                                return policy.canBatch(value.value, saved) && inspectPage(page, fill);
                            },
                        }, snapshot).catch(() => undefined);
                        if (result?.kind !== "filled") break;
                        count++;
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
                const id = request.action === "refresh" ? request.jobId : identify(host, description);
                const job = posting?.id === id ? posting : { id, description, host, title: "Application", employer: "" };
                if (pending === controller) pending = undefined;
                return materials(await preparation.prepare(job, request.action === "prepare"));
            }
            let saveFailed = false;
            const execute = (ticket?: Ticket) => runAssistant({ ...client, ...ticket }, request, {
                answer: request.action === "draft" && request.jobId ?
                    label => preparation.answer(request.jobId!, redact(label)) : undefined,
                ...tools,
                savedQuestions: () => store.answers().filter(a => !a.jobId && !a.review)
                    .map(({ id, question }) => ({ id, question })),
                fillField: request.action === "fill" ? async field => {
                    const { remember, jobId, id, value } = request;
                    const policy = fieldPolicy(field, known.get(id));
                    if (remember && (!policy.canSave(remember, value, jobId) ||
                        remember === "job" && !store.application(jobId!))) throw new AssistantError(stale);
                    // Never send storage policy or other answers to the remote document.
                    const ok = await inspectPage(page, { action: "fill", id, value });
                    if (!ok || !remember) return ok;
                    try {
                        if (policy.contact) store.saveDetails({ ...store.readDetails(), [policy.contact]: value.trim() });
                        else store.rememberAnswer(field.label, value, policy.review, remember === "job" ? jobId : undefined);
                    } catch { saveFailed = true; }
                    return true;
                } : undefined,
            }, snapshot);
            if (request.action === "match" || request.action === "option" || (request.action === "draft" && !request.jobId)) {
                const label = request.action === "match" ? "Match form fields" : request.action === "option" ? "Suggest option" : "Draft answer";
                const result = await pool.run({ label, priority: 0, controller }, execute);
                check();
                if (result.kind === "matches") {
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
