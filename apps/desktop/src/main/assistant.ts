/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Assistant
 */

import { saveLetter } from "./resume.ts";
import { inspectPage } from "./page.ts";
import { documentBudget, previewMenu, type Field } from "@get-hired/career-application";
import { createNavigation } from "./application/navigation.ts";
import { attachDocument } from "./application/attachments.ts";
import { materials, preparationTarget } from "./application/materials.ts";
import { createTracker } from "./tracker.ts";
import { createInspection, keepSource } from "./application/inspection.ts";
import { runFieldRequest } from "./application/field-request.ts";
import type { Result } from "@get-hired/agent-assistant";
import {
    type DecisionCache,
    applicationRequest,
    AssistantError,
    requestSchema,
    stale,
} from "@get-hired/agent-assistant/service";
import type { UsageEvent } from "@get-hired/agent-settings";
import type { Pool } from "./pool.ts";
import type { Preparation } from "./preparation.ts";
import type { openCareerStore } from "@get-hired/career-storage";
import type { BrowserWindow, WebContents } from "electron";
import { applicationSite } from "./postings.ts";
import { mayApply } from "@get-hired/career-profile";

export function createAssistant(
    active: () => WebContents | undefined,
    key: () => Promise<string | undefined>,
    career: () => ReturnType<typeof openCareerStore>,
    recordUsage: (event: UsageEvent) => void,
    pool: Pool,
    preparation: Preparation,
    parent: BrowserWindow,
) {
    const tracker = createTracker(active, career, preparation, parent);
    const inspection = createInspection(preparation, tracker);
    const { sources } = inspection;
    const cache: DecisionCache = new Map();
    const navigate = createNavigation(pool, preparation, key, recordUsage, inspection);
    let pending: AbortController | undefined;
    function cancel() {
        pending?.abort();
        pending = undefined;
    }

    async function run(raw: unknown, automaticJob?: string): Promise<Result> {
        const local = applicationRequest.safeParse(raw);
        const parsed = local.success ? local : requestSchema.safeParse(raw);
        const page = active();
        if (!parsed.success || !page || page.isDestroyed()) {
            return { kind: "error", message: stale };
        }
        const request = parsed.data;
        if (
            (request.action === "next" && !automaticJob) ||
            (automaticJob !== undefined && request.action === "letter" && request.reviewed)
        ) {
            return { kind: "error", message: stale };
        }
        const url = page.getURL();
        const controller = new AbortController();
        let revision: number | undefined;
        function snapshot() {
            const profile = career().read();
            revision = profile.revision;
            return profile;
        }
        const current = () =>
            !controller.signal.aborted &&
            active() === page &&
            !page.isDestroyed() &&
            page.getURL() === url &&
            !page.isLoadingMainFrame();
        const allowed =
            automaticJob === undefined
                ? undefined
                : () => {
                      if (
                          !current() ||
                          !automaticJob ||
                          ("jobId" in request && request.jobId && request.jobId !== automaticJob)
                      ) {
                          return false;
                      }
                      const observed = preparation.snapshot(page);
                      const id = request.action === "open" ? request.jobId : inspection.fieldState(page).posting?.id;
                      return (
                          automaticJob === id && mayApply(career().permissions(), applicationSite(url), observed?.frame)
                      );
                  };
        let policy: string;
        const check = () => {
            if (!current()) {
                throw new AssistantError(stale);
            }
            if ((allowed && !allowed()) || policy !== JSON.stringify(career().permissions())) {
                throw new AssistantError("Sol access changed. Review this step again.");
            }
            if (revision !== undefined && career().revision() !== revision) {
                throw new AssistantError("Profile changed. Run the request again.");
            }
        };
        try {
            // Background scans may overlap a foreground action, but cannot replace its cancellation handle.
            const store = career();
            const host = new URL(url).hostname;
            policy = JSON.stringify(store.permissions());
            check();
            if (request.action === "detect") {
                return await inspection.context({ page, store, url, check }, request.version);
            }
            if (request.action === "forgetStyle") {
                const job = store.posting(request.jobId);
                if (!job || !store.forgetStyle(job, request.version)) {
                    throw new AssistantError(stale);
                }
                return materials(store.application(request.jobId), store, snapshot, check);
            }
            if (request.action === "load") {
                const job = store.application(request.jobId);
                const posting = !job && store.posting(request.jobId);
                return posting ? { kind: "expired", posting } : materials(job, store, snapshot, check);
            }
            if (request.action === "reveal") {
                const found = await inspectPage(page, request);
                check();
                if (found !== "focused" && found !== "revealed") {
                    throw new AssistantError(stale);
                }
                return { kind: "revealed", focused: found === "focused" };
            }
            if (request.action === "scan") {
                return await inspection.fields({ page, store, url, check }, snapshot);
            }
            if (request.action === "exportLetter") {
                const letter = store.application(request.jobId)?.letter;
                if (!letter || letter.id !== request.expected) {
                    throw new AssistantError(stale);
                }
                const details = store.readDetails();
                const name = details.fullName || [details.firstName, details.lastName].filter(Boolean).join(" ");
                try {
                    return {
                        kind: "exported",
                        saved: await saveLetter(parent, letter.text, name, () => {
                            check();
                            if (store.application(request.jobId)?.letter?.id !== request.expected) {
                                throw new AssistantError(stale);
                            }
                        }),
                    };
                } catch (error) {
                    if (error instanceof AssistantError) {
                        throw error;
                    }
                    throw new AssistantError("Check the letter fits on one page and the file can be saved.");
                }
            }
            if (request.action === "composeLetter" || request.action === "editLetter") {
                if (request.action === "editLetter") {
                    const saved = store.editLetter(request.jobId, request.expected, request.text);
                    if (!saved) {
                        throw new AssistantError("Check the latest draft and its character limit.");
                    }
                    return materials(saved, store, snapshot, check);
                }
                const prior = store.application(request.jobId)?.letter;
                const target = prior?.target ?? {
                    kind: "file",
                    label: "Cover letter",
                    help: "",
                    limit: documentBudget,
                };
                await preparation.letter(request.jobId, target, request.regenerate);
                return materials(store.application(request.jobId), store, snapshot, check);
            }
            if (request.action === "refresh" || request.action === "analyze") {
                const record = tracker.current(page);
                const job = await preparationTarget(request, { page, store, host });
                check();
                if (automaticJob !== undefined && job.id !== automaticJob) {
                    throw new AssistantError(stale);
                }
                const prepared = await preparation.prepare(job, allowed);
                check();
                if (record?.jobId === prepared.id) {
                    store.tracker.saveReport(record.id, prepared.report);
                }
                const detected = sources.get(page);
                return materials(
                    store.permissions().learn && detected?.url === url
                        ? keepSource(store, prepared, detected.source)
                        : prepared,
                    store,
                    snapshot,
                    check,
                );
            }
            if (pending) {
                throw new AssistantError("Wait for the current request to finish.");
            }
            pending = controller;
            if (request.action === "choices") {
                // Read only ordinary, empty Workday dropdowns requested by the expanded indicator.
                const scan = await inspectPage(page, { action: "scan" });
                check();
                const options: Record<string, string[]> = {};
                if (scan?.platform === "Workday") {
                    for (const field of scan.fields as Field[]) {
                        if (!request.ids.includes(field.id) || !previewMenu(field)) {
                            continue;
                        }
                        const choices = await inspectPage(page, { action: "focusMenu", id: field.id, preview: true });
                        check();
                        if (Array.isArray(choices)) {
                            options[field.id] = choices;
                        }
                    }
                }
                return { kind: "choices", options };
            }
            if (request.action === "forget") {
                preparation.forget(request.jobId);
                return { kind: "forgotten" };
            }
            if (request.action === "open" || request.action === "plan" || request.action === "next") {
                return await navigate(request, page, store, controller, check);
            }
            const record = tracker.current(page);
            if (request.action === "letter" || request.action === "upload") {
                return await attachDocument(request, {
                    page,
                    parent,
                    store,
                    preparation,
                    allowed,
                    record,
                    check,
                    snapshot,
                    classify: inspection.fieldState(page).classify,
                });
            }

            return await runFieldRequest(
                request,
                { page, store, record, check, cache, ...inspection.fieldState(page) },
                {
                    client: { key, signal: controller.signal, record: recordUsage, check },
                    controller,
                    pool,
                    preparation,
                    allowed,
                    snapshot,
                    pinRevision(value) {
                        revision = value;
                    },
                },
            );
        } catch (error) {
            return {
                kind: "error",
                message:
                    error instanceof AssistantError
                        ? error.message
                        : "Could not read the page or validate the response. Try again.",
            };
        } finally {
            if (pending === controller) {
                pending = undefined;
            }
        }
    }
    return { run, cancel, track: tracker.track };
}
