/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Autofill
 */

import type { FlowPlan, Request, Result } from "@get-hired/agent-assistant";
import {
    fieldKey,
    answerAction,
    recoveryTopic,
    suggestField,
    type Field,
    type Materials,
    type Posting,
} from "@get-hired/career-application";
import { type Details } from "@get-hired/career-profile";
import { batchValue } from "./review.ts";
import type { SavedAnswer } from "@get-hired/career-profile/answers";
import type { Scan, ApplicationDraft, UpdateDraft } from "./state.ts";

import type { TaskState, Outcome } from "./session.ts";
import { type Batch, emptyResume } from "./batch.ts";
import { fillSkill, fillChoice, dynamicSource, type AutofillRequest } from "./answers.ts";

// A pass owns a single scan. Return to the observer whenever the next
// operation needs controls or answers that a previous write could change.
export async function autofill(
    { fields, upload, row, letter }: Batch,
    {
        draft,
        details,
        answers,
        request,
        update,
        application,
        scan,
        tasks,
        plan,
        documents,
    }: {
        plan: FlowPlan;
        documents?: boolean;
        scan: Scan;
        tasks: TaskState;
        draft: ApplicationDraft;
        details: Details;
        answers: SavedAnswer[];
        update: UpdateDraft;
        application: {
            materials?: Materials | undefined;
            posting?: Posting | undefined;
            expired?: Posting | undefined;
            accept(result: Result): void;
        };
        request: AutofillRequest;
    },
) {
    const { posting, expired, accept } = application;
    let job = application.materials;
    let issue = "";
    const considered = new Set<string>();
    const { outcomes, matched, replaced, counted } = tasks;
    const workKey = (field: Field) => fieldKey(field, scan.step);
    const record = (field: Field, result: Outcome) => {
        considered.add(field.id);
        outcomes.set(workKey(field), result);
    };
    const reconsider = new Set<string>();
    const reasons: string[] = [];
    function finish() {
        const completed = fields.filter((field) => {
            if (!considered.has(field.id)) {
                return false;
            }
            const key = workKey(field);
            if (reconsider.has(field.id)) {
                if (!replaced.has(key)) {
                    replaced.add(key);
                    outcomes.delete(key);
                    return false;
                }
                outcomes.set(key, "review");
                issue ||= "The site keeps replacing fields. Review the remaining questions.";
            }
            if (!outcomes.has(key)) {
                outcomes.set(key, "skipped");
            }
            if (counted.has(key)) {
                return false;
            }
            counted.add(key);
            return true;
        });
        return { reasons, issue, considered: completed };
    }
    const { rows } = draft;
    const matches = { ...draft.matches };
    const source = expired ?? posting;
    const needsMaterials = !!upload || !!letter;
    async function prepare() {
        if (!needsMaterials || job || !source || !plan.prepare) {
            return;
        }
        const { description, title, host, employer, url, location } = source;
        const result = await request(
            expired
                ? { action: "refresh", jobId: expired.id }
                : { action: "analyze", text: description, source: { title, host, employer, url, location } },
            "Analyzing job and preparing resume…",
        );
        if (result.kind === "report" && result.materials) {
            job = result.materials;
            accept(result);
        } else {
            issue = result.kind === "error" ? result.message : "Could not prepare this job.";
            if (upload) {
                outcomes.set(upload.key, "failed");
            }
            if (letter) {
                record(letter, "failed");
            }
        }
    }
    const eligible = fields
        .filter((field) => field !== letter)
        .sort((a, b) => Number(!!b.required) - Number(!!a.required));

    const resolve = (field: Field) =>
        suggestField(
            field,
            matches[field.id],
            undefined,
            rows,
            answers,
            job,
            details,
            scan.history,
            job ?? scan.memoryJob,
        );

    async function write(values: Extract<Request, { action: "batch" }>["values"]) {
        if (!values.length) {
            return;
        }
        // A dispatched write without a receipt cannot be safely replayed.
        const dispatched = fields.filter((field) => values.some((value) => value.id === field.id));
        for (const field of dispatched) {
            record(field, "review");
        }
        const result = await request(
            { action: "batch", jobId: job?.id, values, adaptive: plan.local ? undefined : true },
            needsMaterials && source && !job && plan.prepare
                ? "Filling contact details while preparing the resume…"
                : "Filling empty fields…",
        );
        if (result.kind === "progress") {
            for (const field of dispatched) {
                if (result.verified?.includes(field.id)) {
                    record(field, "verified");
                }
            }
            for (const id of result.missing ?? []) {
                reconsider.add(id);
            }
            if (result.count + (result.missing?.length ?? 0) === values.length) {
                return;
            }
        }
        const failed =
            result.kind === "progress" &&
            dispatched.find((field) => !result.verified?.includes(field.id) && !result.missing?.includes(field.id));
        if (failed) {
            reasons.push("Check on site · " + failed.label);
            issue ||= "The site did not confirm every write. Review the remaining fields.";
            return;
        }
        issue ||=
            result.kind === "error"
                ? result.message
                : "The form changed or rejected a value. Review the remaining fields.";
    }
    async function fillReady(target: Field[]) {
        const ready = target.flatMap<Extract<Request, { action: "batch" }>["values"][number]>((field) => {
            const item = resolve(field);
            if (!plan.local && !item.saved && dynamicSource(item, scan.platform)) {
                return [];
            }
            const entry = batchValue(item, scan.settings?.reuse);
            if (!entry) {
                if (
                    !plan.local &&
                    !item.value &&
                    !item.saved &&
                    !item.rule &&
                    field.control === "dropdown" &&
                    field.options.length &&
                    field.options.length <= 30 &&
                    recoveryTopic(field)
                ) {
                    // Resolve the intended value without treating a missing
                    // menu label as permission to write it.
                    const intended = resolve({ ...field, options: [], custom: true });
                    if (intended.policy.canBatch(intended.value)) {
                        return { id: field.id, value: intended.value, resolveOption: true };
                    }
                }
                return [];
            }
            if (item.rule) {
                reasons.push(field.label + " · " + item.rule.reason);
            }
            return entry;
        });
        await write(ready);
        return !!ready.length;
    }
    // Start deterministic contact fields before waiting on the shared Sol job.
    const [, wroteContacts] = await Promise.all([
        prepare(),
        fillReady(
            eligible.filter((f) => {
                const { policy } = resolve(f);
                return (plan.local || !policy.allowMatch) && !!policy.contact && !policy.memoryScopes.includes("job");
            }),
        ),
    ]);
    if (wroteContacts) {
        return finish();
    }
    const unavailable = needsMaterials && !!source && !job;
    // Adding history or attaching a resume can replace every other node.
    // Never match questions against the snapshot from before that action.
    if (row) {
        const { key, button, count } = row;
        outcomes.set(key, "review");
        const result = await request(
            { action: "add", id: button.id, section: button.section, count, jobId: job?.id },
            "Adding " + button.section + " rows…",
        );
        if (result.kind !== "progress" || result.count !== count) {
            issue ||= "Review the remaining history rows.";
        } else {
            outcomes.set(key, "verified");
        }
        return finish();
    }

    // An optional letter must never exhaust the budget before required fields.
    const letterDue = letter && (letter.required || !eligible.some((f) => f.required));
    if (upload && !outcomes.has(upload.key)) {
        if (!plan.attach || unavailable || (job && emptyResume(job))) {
            outcomes.set(upload.key, unavailable ? "failed" : "review");
            issue ||=
                job && emptyResume(job)
                    ? "No matching resume content. Review your profile before attaching it."
                    : "Check the resume on the site.";
        } else {
            await documentTask(
                upload.key,
                { action: "upload", id: upload.id, jobId: job?.id, documents },
                "Attaching resume…",
            );
            return finish();
        }
    }
    if (letter && letterDue && !considered.has(letter.id)) {
        considered.add(letter.id);
        // A current draft is bound to this job, profile revision and writing
        // context. The desktop checks those bindings again before writing.
        if (job && (!plan.local || job.coverLetter)) {
            await documentTask(
                workKey(letter),
                { action: "letter", jobId: job.id, id: letter.id, documents },
                details.letter === "preview"
                    ? "Drafting your cover letter for review…"
                    : "Preparing your cover letter…",
            );
            accept(await request({ action: "load", jobId: job.id }, "Updating job materials…"));
        } else {
            record(letter, "failed");
            issue ||= "A verified job and AI access are needed for the cover letter.";
        }
        return finish();
    }
    async function documentTask(
        key: string,
        input: Extract<Request, { action: "letter" | "upload" }>,
        message: string,
    ) {
        outcomes.set(key, "review");
        const result = await request(input, message);
        if (result.kind === "document") {
            if (result.saveFailed) {
                reasons.push("The document was added to the form. Could not save it to application history.");
            }
            if (result.receipt === "review") {
                issue ||= "Check the document on the site before retrying.";
            } else {
                outcomes.set(key, result.receipt === "selected" ? "selected" : "verified");
            }
        } else if (result.kind === "answer") {
            outcomes.set(key, "skipped");
        } else {
            outcomes.set(key, "failed");
            issue ||= result.kind === "error" ? result.message : "Could not prepare this document.";
        }
    }

    const route = (f: Field) => answerAction(resolve(f), plan, job?.id, scan.settings?.reuse);
    const pending = new Set(eligible.filter((f) => !matched.has(f.id) && route(f) === "match"));
    if (await fillReady(eligible.filter((f) => route(f) === "batch" && (!unavailable || !!f.section)))) {
        return finish();
    }
    // Bound each classification pass so a late or rejected response cannot
    // discard the rest of a long form. Re-scan before the next group.
    const group = [...pending].slice(0, 8);
    const current = eligible.filter((field) => !pending.has(field) || group.includes(field));
    if (group.length) {
        const result = await request(
            { action: "match", jobId: job?.id, ids: group.map((f) => f.id) },
            "Luna is matching fields and checking memory…",
        );
        if (result.kind === "matches") {
            Object.assign(matches, result.matches);
            for (const id of result.missing ?? []) {
                reconsider.add(id);
            }
            for (const field of group) {
                if (reconsider.has(field.id)) {
                    considered.add(field.id);
                    continue;
                }
                matched.add(field.id);
                const decision = result.decisions?.[field.id];
                if (decision) {
                    current[current.indexOf(field)] = { ...field, decision };
                }
                matches[field.id] ??= "ask";
            }
            update({ matches });
        } else {
            for (const field of group) {
                record(field, "failed");
                matches[field.id] = "ask";
            }
            issue ||= result.kind === "error" ? result.message : "Review unmatched fields.";
            return finish();
        }
    }
    const live = current.filter((field) => !considered.has(field.id));
    const actions = {
        request,
        write,
        warn(message: string) {
            issue ||= message;
        },
    };
    function finishAnswer({ field, failed }: { field: Field; failed: boolean }) {
        if (failed) {
            record(field, "failed");
        } else {
            considered.add(field.id);
        }
        return finish();
    }
    if (!plan.local) {
        if (
            group.length &&
            (await fillReady(live.filter((f) => matched.has(f.id) && (!unavailable || !!resolve(f).policy.contact))))
        ) {
            return finish();
        }
        const choice = await fillChoice(live.map(resolve), scan.platform, actions);
        if (choice) {
            return finishAnswer(choice);
        }
    }
    if (plan.answer && !plan.local && !unavailable && scan.token) {
        const skill = await fillSkill(live.map(resolve), actions);
        if (skill) {
            return finishAnswer(skill);
        }
        const targets = live.filter((f) => route(f) === "solve").slice(0, 20);
        if (targets.length) {
            for (const field of targets) {
                record(field, "review");
            }
            const result = await request(
                { action: "solve", token: scan.token, ids: targets.map((f) => f.id), jobId: job?.id ?? source?.id },
                "Sol is checking evidence and completing application questions…",
            );
            if (result.kind === "solved") {
                for (const field of targets) {
                    if (result.verified.includes(field.id)) {
                        record(field, "verified");
                        if (result.reused.includes(field.id)) {
                            reasons.push(field.label + " · Reused saved answer");
                        }
                    } else if (result.missing.includes(field.id)) {
                        reconsider.add(field.id);
                    } else if (result.attempted.includes(field.id)) {
                        reasons.push("Check on site · " + field.label);
                    } else if (result.interrupted) {
                        record(field, "failed");
                    } else {
                        record(field, "skipped");
                        reasons.push(field.label + " · " + (result.review[field.id] ?? "Review required"));
                    }
                }
                if (result.interrupted) {
                    issue ||= "Sol stopped early. Check the remaining answers.";
                }
            } else {
                issue ||= result.kind === "error" ? result.message : "Review the remaining questions.";
            }
            return finish();
        }
    }
    for (const field of current) {
        considered.add(field.id);
    }
    return finish();
}
