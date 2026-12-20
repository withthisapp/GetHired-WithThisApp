/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Autofill
 */

import type { FlowPlan, Request, Result } from "@get-hired/agent-assistant";
import {
    comparisonKind,
    contextKind,
    recoveryTopic,
    semanticCandidate,
    suggestField,
    unmappedYesNo,
    type Field,
    type Materials,
    type Posting,
} from "@get-hired/career-application";
import { applicationFields, type ApplicationKey, type Details } from "@get-hired/career-profile";
import { batchValue } from "./review.ts";
import type { SavedAnswer } from "@get-hired/career-profile/answers";
import type { Scan, PanelDraft, UpdateDraft } from "./state.ts";

import { pendingRows, pendingUpload, emptyResume } from "./batch.ts";
import { answerQuestions, fillChoices, dynamicSource, type AutofillRequest } from "./answers.ts";

const profileKeys = Object.keys(applicationFields) as ApplicationKey[];
const binaryAnswer = (value?: string) => /^(yes|no)$/i.test(value?.trim() ?? "");

export async function autofill(
    fields: Field[],
    {
        draft,
        details,
        answers,
        request,
        update,
        application,
        scan,
        seen,
        plan,
        documents,
    }: {
        plan: FlowPlan;
        documents?: boolean;
        scan: Scan;
        seen: Set<string>;
        draft: PanelDraft;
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
    let filled = 0;
    let attached = false;
    const { edits, rows, remember } = draft;
    const matches = { ...draft.matches };
    const source = expired ?? posting;
    async function prepare() {
        if (job || !source || !plan.prepare) {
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
        }
    }
    const eligible = fields.filter((f) => edits[f.id] === undefined && !remember[f.id]);
    const resolve = (field: Field) =>
        suggestField(field, matches[field.id], undefined, rows, answers, job, details, scan.history);
    const reasons: string[] = [];
    const attempted = new Set<string>();
    async function write(values: Extract<Request, { action: "batch" }>["values"]) {
        if (!values.length) {
            return;
        }
        const result = await request(
            { action: "batch", jobId: job?.id, values, adaptive: plan.local ? undefined : true },
            source && !job && plan.prepare
                ? "Filling contact details while preparing the resume…"
                : "Filling empty fields…",
        );
        if (result.kind === "progress") {
            filled += result.count;
            if (result.count === values.length) {
                return;
            }
        }
        const failed = result.kind === "progress" && fields.find((field) => field.id === result.failed);
        if (failed) {
            reasons.push("Check on site · " + failed.label);
            return;
        }
        issue ||=
            result.kind === "error"
                ? result.message
                : "The form changed or rejected a value. Review the remaining fields.";
    }
    async function fillReady(target: Field[]) {
        const ready = target.flatMap<Extract<Request, { action: "batch" }>["values"][number]>((field) => {
            if (attempted.has(field.id)) {
                return [];
            }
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
                        attempted.add(field.id);
                        return { id: field.id, value: intended.value, resolveOption: true };
                    }
                }
                return [];
            }
            attempted.add(field.id);
            if (item.rule) {
                reasons.push(field.label + " · " + item.rule.reason);
            }
            return entry;
        });
        await write(ready);
    }
    const immediate = eligible.filter((f) => plan.local || !resolve(f).policy.allowMatch);
    // Start deterministic contact fields before waiting on the shared Sol job.
    await Promise.all([
        prepare(),
        fillReady(
            immediate.filter((f) => {
                const policy = resolve(f).policy;
                return !!policy.contact && !policy.memoryScopes.includes("job");
            }),
        ),
    ]);
    const unavailable = !!source && !job;
    // Resolve job/company overrides after preparation and before any model
    // classification. Re-read the memory version in the desktop on every write.
    const pending = eligible.filter((field) => {
        if (immediate.includes(field) && (plan.local || !job || !contextKind(field))) {
            return false;
        }
        const item = resolve(field);
        if (item.saved) {
            return false;
        }
        // A classifier can route a fact but cannot invent a Yes/No answer.
        // Check possible sources locally without selecting one. Explicit
        // matching remains available when the applicant wants guidance.
        if (!unmappedYesNo(field) || item.value || item.rule) {
            return true;
        }
        if (
            scan.settings?.reuse !== false &&
            answers.some(
                (a) =>
                    binaryAnswer(a.answer) &&
                    semanticCandidate(a) &&
                    comparisonKind(field, a.question) === "equivalent",
            )
        ) {
            return true;
        }
        // Numeric option IDs such as 1 and 0 are not evidence of a Yes/No
        // preference, even when a profile quantity happens to match an ID.
        return profileKeys.some((key) => binaryAnswer(details[key]));
    });
    await fillReady(eligible.filter((f) => !pending.includes(f) && (!unavailable || !!f.section)));

    for (const { key, button, count } of pendingRows(scan, seen, job?.history)) {
        seen.add(key);
        const result = await request(
            { action: "add", id: button.id, section: button.section, count, jobId: job?.id },
            "Adding " + button.section + " rows…",
        );
        if (result.kind !== "progress" || result.count !== count) {
            issue ||= "Review the remaining history rows.";
        }
    }

    const upload = pendingUpload(scan, seen, documents);
    // A declined or unavailable upload is also a completed decision for this step.

    if (upload) {
        seen.add(upload.key);
    }
    if (upload && plan.attach && !unavailable) {
        const result =
            job && emptyResume(job)
                ? ({
                      kind: "error",
                      message: "No matching resume content. Review your profile before attaching it.",
                  } as const)
                : await request({ action: "upload", id: upload.id, jobId: job?.id, documents }, "Attaching resume…");
        attached = result.kind === "progress";
        if (!attached) {
            issue ||= result.kind === "error" ? result.message : "Attach your resume manually.";
        }
    }
    if (pending.length) {
        const result = await request(
            { action: "match", jobId: job?.id, ids: pending.map((f) => f.id) },
            "Luna is matching fields and checking memory…",
        );
        if (result.kind === "matches") {
            Object.assign(matches, result.matches);
            for (const field of pending) {
                const decision = result.decisions?.[field.id];
                if (decision) {
                    eligible[eligible.indexOf(field)] = { ...field, decision };
                }
                matches[field.id] ??= "ask";
            }
            update({ matches });
        } else {
            for (const field of pending) {
                matches[field.id] = "ask";
            }
            issue ||= result.kind === "error" ? result.message : "Review unmatched fields.";
        }
    }
    const actions = {
        request,
        write,
        warn(message: string) {
            issue ||= message;
        },
    };
    if (!plan.local) {
        await fillReady(eligible.filter((f) => !unavailable || !!resolve(f).policy.contact));

        const choices = eligible.filter((field) => !attempted.has(field.id)).map(resolve);
        await fillChoices(choices, scan.platform, actions);
    }
    const letters = eligible.filter((f) => f.letter);
    if (
        job &&
        !plan.local &&
        (details.letter || documents) &&
        details.letter !== "skip" &&
        letters.length === 1 &&
        !seen.has("letter:" + job.id)
    ) {
        seen.add("letter:" + job.id);
        const result = await request(
            { action: "letter", jobId: job.id, id: letters[0]!.id, documents },
            details.letter === "preview"
                ? "Drafting your cover letter for review…"
                : "Preparing and attaching your cover letter…",
        );
        if (result.kind === "progress") {
            filled++;
        } else if (result.kind !== "answer") {
            issue ||= result.kind === "error" ? result.message : "Check the cover letter.";
        }
        accept(await request({ action: "load", jobId: job.id }, "Updating job materials…"));
    }
    if (plan.answer && !unavailable) {
        const drafted = await answerQuestions(eligible.map(resolve), details.additional, job?.id, actions);
        if (drafted && job) {
            accept(await request({ action: "load", jobId: job.id }, "Updating job materials…"));
        }
    }
    return { filled, reasons, attached, issue };
}
