/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Navigation
 */

import type { WebContents } from "electron";
import type { Field } from "@get-hired/career-application";
import type { openCareerStore } from "@get-hired/career-storage";
import type { UsageEvent } from "@get-hired/agent-settings";
import { redact, type FlowPlan, type Request, type Result } from "@get-hired/agent-assistant";
import { flowInput, planApplication, AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { Preparation } from "../preparation.ts";
import type { Pool } from "../pool.ts";
import { applicationSite, identify, postingFor } from "../postings.ts";
import { inspectPage } from "../page.ts";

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

type Navigation = Extract<Request, { action: "open" | "plan" | "next" }>;

export function createNavigation(
    pool: Pool,
    preparation: Preparation,
    key: () => Promise<string | undefined>,
    record: (event: UsageEvent) => void,
    sources: WeakMap<WebContents, { url: string; source: string }>,
) {
    const guestLinks = new WeakMap<WebContents, { jobId: string; url: string }>();
    const plans = new WeakMap<WebContents, { document: string; cache: Map<string, FlowPlan> }>();

    return async function navigate(
        request: Navigation,
        page: WebContents,
        store: ReturnType<typeof openCareerStore>,
        controller: AbortController,
        check: () => void,
    ): Promise<Result> {
        const url = page.getURL();
        const host = new URL(url).hostname;
        const client = { signal: controller.signal, record, check };
        async function decide(input: ReturnType<typeof flowInput>, scope: string): Promise<FlowPlan> {
            const apiKey = await key();
            check();
            if (!apiKey) {
                return {
                    kind: "plan",
                    action: input.candidate,
                    prepare: false,
                    answer: false,
                    attach: input.upload,
                    local: true,
                };
            }
            const document = preparation.snapshot(page)?.document;
            if (!document) {
                throw new AssistantError(stale);
            }
            const prior = plans.get(page);
            const cache = prior?.document === document ? prior.cache : new Map<string, FlowPlan>();
            const fingerprint = JSON.stringify([url, scope, input]);
            const cached = cache.get(fingerprint);
            if (cached) {
                return cached;
            }
            const result = await pool.run({ label: "Plan application step", priority: 0, controller }, (ticket) =>
                planApplication({ ...client, ...ticket, key: apiKey }, input),
            );
            check();
            if (preparation.snapshot(page)?.document !== document) {
                throw new AssistantError(stale);
            }
            if (cache.size >= 24) {
                cache.clear();
            }
            if (result.action === input.candidate) {
                cache.set(fingerprint, result);
            }
            plans.set(page, { document, cache });
            return result;
        }
        if (request.action === "open") {
            const link = await inspectPage(page, { action: "entry" });
            check();
            const prior = guestLinks.get(page);
            const continuation = prior?.url === url && prior.jobId === request.jobId && link?.manual;
            if (
                !continuation &&
                (!link?.posting || identify(host, redact(link.posting.description).slice(0, 16000)) !== request.jobId)
            ) {
                throw new AssistantError(stale);
            }
            const input = flowInput(link.manual ? "continue_as_guest" : "open_application", {
                platform: link.platform,
                link: link.label,
                job: true,
                title: link.posting?.title,
            });
            const plan = await decide(input, request.jobId);
            if (plan.action !== input.candidate) {
                throw new AssistantError("Check the application link and continue on the site.");
            }
            const fresh = await inspectPage(page, { action: "entry" });
            check();
            if (
                fresh?.document !== link.document ||
                fresh?.url !== link.url ||
                fresh?.label !== link.label ||
                fresh.posting?.description !== link.posting?.description
            ) {
                throw new AssistantError(stale);
            }
            const detected = sources.get(page);
            const source = continuation && detected?.url === url ? detected.source : sourceChannel(url, link.referrer);
            if (source) {
                sources.set(page, { url: fresh.url, source });
            } else {
                sources.delete(page);
            }
            guestLinks.delete(page);
            if (link.platform === "Workday" && !link.manual) {
                guestLinks.set(page, { jobId: request.jobId, url: link.url });
            }
            // The job description disappears at Workday's account gate. Start the
            // shared job task while the applicant signs in, before leaving the JD.
            if (link.platform === "Workday" && !continuation && !plan.local && store.preferences().applyOnOpen) {
                const job = postingFor(host, fresh.posting, url);
                if (job?.id === request.jobId && !store.posting(job.id)) {
                    void preparation.prepare(job).catch(() => {});
                }
            }
            void page.loadURL(fresh.url).catch(() => {});
            return { kind: "progress", count: 1 };
        }

        const scan = await inspectPage(page, { action: "scan" });
        check();
        const next = request.action === "next";
        const prefs = store.preferences();
        const canAdvance = (settings: typeof prefs) =>
            settings.autoNext || (settings.applyOnOpen && applicationSite(url) && !!scan?.platform && !scan.frame);
        if (!scan || (next ? !canAdvance(prefs) || scan.next !== request.id : scan.token !== request.token)) {
            throw new AssistantError(stale);
        }
        const input = flowInput(next ? "next_step" : "fill_fields", {
            platform: scan.platform,
            progress: scan.progress,
            nextLabel: next ? scan.nextLabel : undefined,
            guest: scan.guest,
            final: scan.final,
            fields: scan.fields,
            history: !!scan.add.length || scan.fields.some((f: Field) => !!f.section),
            job: !next && request.job,
            upload: !next && !!scan.resume && (prefs.upload || (request.job && request.documents)),
        });
        const plan = await decide(input, scan.step);
        check();
        if (next) {
            if (
                plan.action !== "next_step" ||
                !canAdvance(store.preferences()) ||
                !(await inspectPage(page, request))
            ) {
                throw new AssistantError("Review this step and continue manually.");
            }
            return { kind: "progress", count: 1 };
        }
        const current = await inspectPage(page, { action: "scan" });
        check();
        if (current?.token !== request.token) {
            throw new AssistantError(stale);
        }
        return plan;
    };
}
