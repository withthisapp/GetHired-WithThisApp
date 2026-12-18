/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Autofill
 */

import type { FlowPlan, Request, Result } from "@get-hired/agent-assistant";
import { contextKind, categories, optionCategory, suggestField, type Field, type Materials, type Posting } from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";
import { memoryVersion, type SavedAnswer } from "@get-hired/career-profile/answers";
import type { PanelDraft, UpdateDraft } from "./state.ts";

// A site may rebuild its controls after every change. Only a fresh scan can
// authorize a write, but a replacement alone must not trigger another AI call.
export function fieldKey(field: Field, step?: string) {
    return JSON.stringify([step, field.section, field.row, field.kind, field.label, field.autocomplete, field.group, field.help, field.limit, field.custom ? [] : field.options.map(o => o.text)]);
}

export type Scan = Extract<Result, { kind: "fields" }>;

export async function autofill(fields: Field[], { draft, details, answers, request, update, application, scan, seen, plan }: {
    plan: FlowPlan;
    scan: Scan; seen: Set<string>;
    draft: PanelDraft; details: Details; answers: SavedAnswer[]; update: UpdateDraft;
    application: { materials?: Materials; posting?: Posting; expired?: Posting; accept(result: Result): void };
    request(input: Request, status: string): Promise<Result>;
}) {
    const { posting, expired, accept } = application;
    let job = application.materials;
    let issue = "";
    let filled = 0;
    let attached = false;
    const { edits, rows, remember } = draft;
    const matches = { ...draft.matches };
    const source = expired ?? posting;
    async function prepare() {
        if (job || !source || !plan.prepare) return;
        const { description, title, host, employer, url, location } = source;
        const result = await request(expired ? { action: "refresh", jobId: expired.id } :
            { action: "analyze", text: description, source: { title, host, employer, url, location } }, "Analyzing job and preparing resume…");
        if (result.kind === "report" && result.materials) {
            job = result.materials;
            accept(result);
        } else issue = result.kind === "error" ? result.message : "Could not prepare this job.";
    }
    const eligible = fields.filter(f => edits[f.id] === undefined && !remember[f.id]);
    const resolve = (field: Field) => suggestField(field, matches[field.id], undefined, rows, answers, job, details, scan.history);
    const reasons: string[] = [];
    const attempted = new Set<string>();
    const dynamicSource = (field: Field) => !plan.local && scan.platform === "Workday" && field.custom &&
        !field.options.length && resolve(field).policy.contact === "source" &&
        categories.source.some(name => name.toLowerCase() === resolve(field).raw.toLowerCase());
    async function fillReady(target: Field[]) {
        const ready = target.map(resolve).flatMap(({ field, policy, value, saved, rule }) => {
            const profile = rule?.value && scan.settings?.reuse ? true as const : undefined;
            if (attempted.has(field.id) || !saved && dynamicSource(field) || !profile && (rule || !policy.canBatch(value, saved, undefined, scan.settings?.reuse))) return [];
            attempted.add(field.id);
            if (profile) reasons.push(field.label + " · " + rule!.reason);
            return [{ id: field.id, value, profile, memory: saved && memoryVersion(saved) }];
        });
        await write(ready);
    }
    const immediate = eligible.filter(f => plan.local || !resolve(f).policy.allowMatch);
    // Start deterministic contact fields before waiting on the shared Sol job.
    await Promise.all([prepare(), fillReady(immediate.filter(f => {
        const policy = resolve(f).policy;
        return !!policy.contact && !policy.memoryScopes.includes("job");
    }))]);
    const unavailable = !!source && !job;
    // Resolve job/company overrides after preparation and before any model
    // classification. Re-read the memory version in the desktop on every write.
    const pending = eligible.filter(f => (!immediate.includes(f) || !plan.local && job && contextKind(f)) && !resolve(f).saved);
    await fillReady(eligible.filter(f => !pending.includes(f) && (!unavailable || !!f.section)));
    for (const button of scan.add) {
        const key = JSON.stringify([scan.step, "add", button.section]);
        const total = (job?.history ?? scan.history ?? []).filter(entry => entry.kind === button.section).length;
        const count = Math.min(20, total - button.count);
        if (count < 1 || seen.has(key) || scan.add.filter(b => b.section === button.section).length !== 1) continue;
        seen.add(key);
        const result = await request({ action: "add", id: button.id, section: button.section, count, jobId: job?.id },
            "Adding " + button.section + " rows…");
        if (result.kind !== "progress" || result.count !== count) issue ||= "Review the remaining history rows.";
    }
    const uploadKey = JSON.stringify([scan.step, "resume"]);
    const checkUpload = scan.resume && scan.settings?.upload && !seen.has(uploadKey);
    // A declined or unavailable upload is also a completed decision for this step.
    if (checkUpload) seen.add(uploadKey);
    if (checkUpload && plan.attach && scan.resume && !unavailable) {
        const result = await request({ action: "upload", id: scan.resume, jobId: job?.id }, "Attaching resume…");
        attached = result.kind === "progress";
        if (!attached) issue ||= result.kind === "error" ? result.message : "Attach your resume manually.";
    }
    if (pending.length) {
        const result = await request({ action: "match", jobId: job?.id, ids: pending.map(f => f.id) }, "Luna is matching fields and checking memory…");
        if (result.kind === "matches") {
            Object.assign(matches, result.matches);
            for (const field of pending) {
                const decision = result.decisions?.[field.id];
                if (decision) eligible[eligible.indexOf(field)] = { ...field, decision };
                matches[field.id] ??= "ask";
            }
            update({ matches });
        } else {
            for (const field of pending) matches[field.id] = "ask";
            issue ||= result.kind === "error" ? result.message : "Review unmatched fields.";
        }
    }
    async function write(values: Extract<Request, { action: "batch" }>["values"]) {
        if (!values.length) return;
        const result = await request({ action: "batch", jobId: job?.id, values }, "Filling empty fields…");
        if (result.kind === "progress") {
            filled += result.count;
            if (result.count === values.length) return;
        }
        issue ||= result.kind === "error" ? result.message : "The form changed or rejected a value. Review the remaining fields.";
    }
    if (!plan.local) await fillReady(eligible.filter(f => !unavailable || !!resolve(f).policy.contact));
    if (!plan.local) for (const field of eligible) {
        const category = dynamicSource(field) ? "source" : optionCategory(field, resolve(field).policy.mapping);
        if (!category || attempted.has(field.id)) continue;
        const { raw, policy, saved } = resolve(field);
        if (saved) continue;
        const key = categories[category].find(v => v.toLowerCase() === raw.toLowerCase());
        if (!key) continue;
        const result = await request({ action: "option", id: field.id }, "Luna is checking menu choices…");
        const value = result.kind === "categories" ? result.choices[key] : "";
        if (value && policy.canBatch(value) && (dynamicSource(field) || field.options.filter(o => o.text === value).length === 1))
            await write([{ id: field.id, value }]);
        else if (dynamicSource(field)) issue ||= "Check the application source on the site.";
    }
    const letters = eligible.filter(f => f.letter);
    if (job && !plan.local && details.letter && details.letter !== "skip" && letters.length === 1 && !seen.has("letter:" + job.id)) {
        seen.add("letter:" + job.id);
        const result = await request({ action: "letter", jobId: job.id, id: letters[0].id }, "Sol is preparing your cover letter…");
        if (result.kind === "progress") filled++;
        else if (result.kind !== "answer") issue ||= result.kind === "error" ? result.message : "Check the cover letter.";
        accept(await request({ action: "load", jobId: job.id }, "Updating job materials…"));
    }
    if (plan.answer && !unavailable) {
        const prepared = eligible.map(resolve);
        const questions = prepared.filter(({ field, policy, value, saved }) => !field.section && !saved && !value &&
            (/^additional information$/i.test(field.label) ? !!details.additional && !!job && policy.allowDraft :
                policy.skill || policy.mapping === "question" && policy.allowDraft));
        let drafted = false;
        for (const [i, { field, policy }] of questions.entries()) {
            const step = (i + 1) + " of " + questions.length + "…";
            const result = await request(policy.skill ? { action: "option", id: field.id } :
                { action: "draft", id: field.id, jobId: job?.id }, (policy.skill ? "Choosing option " : "Sol is answering ") + step);
            if (result.kind === "error") {
                issue ||= result.message;
                continue;
            }
            if (result.kind === "answer") drafted = true;
            const value = result.kind === "answer" ? result.text : result.kind === "option" ? result.value : "";
            if (!policy.canBatch(value)) {
                issue ||= "An answer did not fit. Review the remaining fields.";
                continue;
            }
            await write([{ id: field.id, value }]);
        }
        if (drafted && job) accept(await request({ action: "load", jobId: job.id }, "Updating job materials…"));
    }
    return { filled, reasons, attached, issue, jobId: job?.id ?? source?.id ?? "" };
}
