/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Navigation
 */

import { documentAccess } from "@get-hired/career-profile";
import type { WebContents } from "electron";
import { documentSlot, authorize, mayAdvance, localMapping, privacy, type Field } from "@get-hired/career-application";
import type { openCareerStore } from "@get-hired/career-storage";
import type { UsageEvent } from "@get-hired/agent-settings";
import { redact, type FlowPlan, type Request, type Result } from "@get-hired/agent-assistant";
import { sourceChannel, type createInspection } from "./inspection.ts";
import {
    identifyDocuments,
    fillPlan,
    flowInput,
    planApplication,
    AssistantError,
    stale,
} from "@get-hired/agent-assistant/service";
import type { Preparation } from "../preparation.ts";
import type { Pool } from "../pool.ts";
import { applicationSite, identify } from "../postings.ts";
import { inspectPage } from "../page.ts";

type Navigation = Extract<Request, { action: "open" | "plan" | "next" }>;
type Approval = { plan: FlowPlan; allowed: Set<string> };

function hasContactInput(fields: Field[]) {
    return fields.some((field) => {
        if (field.siteOnly || field.appendable || !["text", "email", "tel"].includes(field.kind)) {
            return false;
        }
        // Require a recognizable label, independent of the site's autocomplete hint.
        const contact = localMapping({ ...field, autocomplete: "" });
        return !!contact && ["firstName", "lastName", "preferredName", "fullName", "email", "phone"].includes(contact);
    });
}

// Reuse a step decision only as its approved work shrinks. A country or
// region selector can reveal the next address fields in the same group.
function fillControls(fields: Field[]) {
    const current = new Set<string>();
    const dependents = new Set<string>();
    for (const field of fields) {
        const { kind, group, label, id } = field;
        let key = id;
        if (!privacy(field) && !field.section && !field.questionnaire && !field.appendable && !field.unverified) {
            const address = (kind === "select" || kind === "text") && localMapping({ ...field, autocomplete: "" });
            const location = (part: string) => JSON.stringify(["address", group, part]);
            if (address === "country" || address === "region" || address === "city") {
                key = location(address);
                if (kind === "select" && address !== "city") {
                    dependents.add(location("city"));
                    if (address === "country") {
                        dependents.add(location("region"));
                    }
                }
            } else {
                key = JSON.stringify([kind, redact(label), group && redact(group), field.required, field.autocomplete]);
            }
        }
        // A new duplicate is a new question. Keep protected controls opaque.
        current.add(current.has(key) ? id : key);
    }
    return { current: [...current], allowed: new Set([...current, ...dependents]) };
}

export function createNavigation(
    pool: Pool,
    preparation: Preparation,
    key: () => Promise<string | undefined>,
    record: (event: UsageEvent) => void,
    { sources, fieldState }: ReturnType<typeof createInspection>,
) {
    const guestLinks = new WeakMap<WebContents, { jobId: string; url: string }>();
    const plans = new WeakMap<WebContents, { document: string; cache: Map<string, Approval> }>();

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

        async function decide(
            input: ReturnType<typeof flowInput>,
            scope: string,
            fields: Field[] = [],
            editableDocument?: string,
        ): Promise<FlowPlan> {
            const slot = documentSlot(fields, "letter");
            const cachedLetter =
                input.tools.length === 1 &&
                input.tools[0] === "letter" &&
                slot &&
                fieldState(page).reusable.has(slot.id);
            const apiKey = cachedLetter ? undefined : await key();
            check();
            if (!apiKey) {
                return {
                    kind: "plan",
                    action: input.candidate,
                    tool: input.tools[0],
                    prepare: false,
                    answer: false,
                    attach: input.upload,
                    local: true,
                };
            }
            const snapshot = preparation.snapshot(page);
            if (!snapshot?.document) {
                throw new AssistantError(stale);
            }
            const { document, kind, signedIn, posting } = snapshot;
            const prior = plans.get(page);
            const cache = prior?.document === document ? prior.cache : new Map<string, Approval>();
            const fill = input.candidate === "fill_fields";
            const stage = fill ? { ...input, fields: undefined, canAnswer: undefined, upload: undefined } : input;
            const fingerprint = JSON.stringify([url, scope, kind, signedIn, posting?.id, stage]);
            const { current, allowed } = fillControls(fields);
            // After a contact is filled it leaves the scan. Recheck the live
            // document and retain the contact proof only for the same shrinking step.
            if (cache.size >= 24 && !cache.has(fingerprint)) {
                cache.clear();
            }
            const proof = cache.get(fingerprint);
            if (
                input.candidate === "fill_fields" &&
                input.tools.length === 1 &&
                editableDocument === document &&
                kind === "application" &&
                !snapshot.frame &&
                applicationSite(url) &&
                input.platform &&
                !input.upload &&
                !fields.some((field) => field.unverified || field.questionnaire || field.kind === "file") &&
                (hasContactInput(fields) ||
                    (proof?.plan.decision === "local" && current.every((id) => proof.allowed.has(id))))
            ) {
                const plan: FlowPlan = { ...fillPlan(input), decision: "local" };
                cache.set(fingerprint, { plan, allowed: new Set(current) });
                plans.set(page, { document, cache });
                return plan;
            }
            const cached = proof?.plan.decision === "local" ? undefined : proof;
            if (cached && !fill) {
                return cached.plan;
            }
            if (
                cached &&
                input.tools.length <= 1 &&
                (!input.canAnswer || cached.plan.answer) &&
                (!input.upload || cached.plan.attach) &&
                current.every((control) => cached.allowed.has(control))
            ) {
                const plan: FlowPlan = {
                    ...cached.plan,
                    answer: input.canAnswer,
                    attach: input.upload,
                    decision: "reused",
                };
                cache.set(fingerprint, { plan, allowed });
                return plan;
            }
            let decision: FlowPlan["decision"] = cache.size ? "stage" : "initial";
            if (cached) {
                decision = current.some((control) => !cached.allowed.has(control)) ? "controls" : "permissions";
            }
            cache.delete(fingerprint);
            const result = await pool.run({ label: "Plan application step", priority: 0, controller }, (ticket) =>
                planApplication({ ...client, ...ticket, key: apiKey }, input),
            );
            check();
            if (preparation.snapshot(page)?.document !== document) {
                throw new AssistantError(stale);
            }
            if (result.action === input.candidate) {
                cache.set(fingerprint, { plan: result, allowed });
            }
            plans.set(page, { document, cache });
            return { ...result, decision };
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
                !authorize({
                    action: link.manual ? "continue_as_guest" : "open_application",
                    approved: plan.action,
                    expected: link.url,
                    live: fresh?.url,
                }) ||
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
            void page.loadURL(fresh.url).catch(() => {});
            return { kind: "progress", count: 1 };
        }

        const scan = await inspectPage(page, { action: "scan" });
        check();
        const next = request.action === "next";
        if (!scan) {
            throw new AssistantError(stale);
        }
        const { classify } = fieldState(page);
        const candidates: Field[] = scan.fields.filter((field: Field) => classify(field));
        const canAdvance = () => applicationSite(url) && mayAdvance(store.permissions(), scan);
        if (next && (!canAdvance() || scan.next !== request.id)) {
            throw new AssistantError(stale);
        }
        function rescan(): Result {
            if (scan.platform && !scan.frame && scan.step) {
                return { kind: "rescan", step: scan.step };
            }
            throw new AssistantError(stale);
        }
        if (!next && scan.token !== request.token) {
            return rescan();
        }
        if (!next) {
            const apiKey = candidates.length ? await key() : undefined;
            check();
            if (candidates.length && apiKey) {
                const results = await pool.run(
                    { controller, priority: 0, label: "Identify application documents" },
                    (ticket) => identifyDocuments({ ...client, ...ticket, key: apiKey }, candidates),
                );
                check();
                candidates.forEach((field, index) => classify(field, results[index]));
                return { kind: "identified" };
            }
        }
        const resume = documentSlot(scan.fields, "resume");
        const access = documentAccess(store.permissions(), !next && request.job && !!request.documents);
        const tools = next
            ? []
            : request.tools.filter((tool) => {
                  if (tool === "resume") {
                      return access.resume && !!resume;
                  }
                  if (tool === "letter") {
                      return access.letter !== "skip" && !!documentSlot(scan.fields, "letter");
                  }
                  return true;
              });
        if (!next && !tools.length) {
            throw new AssistantError(stale);
        }
        const input = flowInput(next ? "next_step" : "fill_fields", {
            tools,
            platform: scan.platform,
            progress: scan.progress,
            nextLabel: next ? scan.nextLabel : undefined,
            guest: scan.guest,
            final: scan.final,
            fields: scan.fields,
            history: !!scan.add.length || scan.fields.some((f: Field) => !!f.section),
            job: !next && request.job,
            upload: !!resume && access.resume,
        });
        const scope = JSON.stringify([scan.step, scan.frame, scan.heading, scan.blocked, scan.nextLabel]);
        const plan = await decide(
            input,
            scope,
            next ? [] : scan.fields,
            scan.frame ? undefined : scan.editableDocument,
        );
        check();
        if (next) {
            if (
                !authorize({
                    action: "next_step",
                    approved: plan.action,
                    enabled: canAdvance(),
                    final: !!scan.final,
                    expected: request.id,
                    live: scan.next,
                }) ||
                !(await inspectPage(page, request))
            ) {
                throw new AssistantError("Review this step and continue manually.");
            }
            return { kind: "progress", count: 1 };
        }
        const current = await inspectPage(page, { action: "scan" });
        check();
        if (current?.token !== request.token) {
            // Initial field groups can mount while a planner is running.
            // Discard the snapshot before any writes. Never replay Next.
            if (
                plan.action === "fill_fields" &&
                current?.platform === scan.platform &&
                !current?.frame &&
                current?.step === scan.step
            ) {
                return rescan();
            }
            throw new AssistantError(stale);
        }
        return plan;
    };
}
