/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Memory
 */

import { memoryVersion } from "@get-hired/career-profile/answers";
import {
    automaticMemory,
    fieldKey,
    fieldPolicy,
    learnRule,
    memoryAdvice,
    memoryTarget,
    savedForField,
    type Field,
    type Mapping,
    type MemoryOrigin,
    type Posting,
} from "@get-hired/career-application";
import { redact, type Request } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";

type Store = ReturnType<typeof openCareerStore>;

type Step = { step?: string | undefined; frame?: string | undefined };
type Retention = NonNullable<Field["retention"]>;

// Page-scoped decisions survive replacement of equivalent controls. They
// never supply a DOM id or authorize a write on a replacement node.
export function formMemory() {
    const notes = new Map<string, { jobId: string | undefined; retention?: Retention; origin?: MemoryOrigin }>();
    const key = (field: Field, scan: Step) => fieldKey(field, JSON.stringify([scan.step, scan.frame]));
    const skip: Retention = { scope: "skip", lifetime: "always" };
    return {
        plan(field: Field, scan: Step, jobId: string | undefined, retention: Retention) {
            notes.set(key(field, scan), { jobId, retention });
        },
        reused(field: Field, scan: Step, jobId: string | undefined, origin: MemoryOrigin) {
            notes.set(key(field, scan), { jobId, origin });
        },
        restore(field: Field, scan: Step, jobId: string | undefined) {
            const note = notes.get(key(field, scan));
            if (!note) {
                return;
            }
            if (note.jobId !== jobId) {
                field.retention = skip;
                return;
            }
            field.retention = note.retention;
            return note.origin;
        },
    };
}

export function postingForMemory(store: Store, jobId?: string, posting?: Posting) {
    if (!jobId) {
        return;
    }
    return posting?.id === jobId ? posting : store.posting(jobId);
}

export function learnSiteChanges(
    store: Store,
    entries: { field: Field; value: string; origin?: MemoryOrigin | undefined }[],
    matches?: Map<string, Mapping>,
    job?: Posting,
) {
    let learned = 0,
        conflicts = 0,
        learnedDetails = false,
        changedDetails = false;
    if (entries.length && store.preferences().learn) {
        const details = store.readDetails();
        for (const { field, value, origin } of entries) {
            const answers = store.answers();
            const policy = fieldPolicy(field, origin ?? matches?.get(field.id));
            const saved = savedForField(field, answers, job?.id, policy.mapping, job);
            // A stale, deleted or converted source cannot become a new
            // independent fact just because the user edited a paraphrase.
            if (origin && (!saved || memoryVersion(saved) !== origin.version || origin.convert)) {
                continue;
            }
            const scope = automaticMemory(field, policy, value, job, saved);
            if (!scope) {
                continue;
            }
            if (scope === policy.contact) {
                if (!details[scope]?.trim()) {
                    details[scope] = value;
                    learnedDetails = true;
                } else if (details[scope] !== value) {
                    changedDetails = true;
                }
                continue;
            }
            if (redact(value) !== value || redact(field.label) !== field.label) {
                continue;
            }
            const target = memoryTarget(field, answers, scope, job?.id, job, policy.mapping);
            if (!target) {
                continue;
            }
            if (scope === "job" && job) {
                store.rememberPosting(job);
            }
            const status = store.rememberAnswer(
                target.previous?.question ?? field.label,
                value,
                false,
                scope === "job" ? job?.id : undefined,
                {
                    learn: true,
                    company: target.company,
                    condition: target.condition,
                    lifetime: memoryAdvice(field, policy.mapping).duration,
                },
            );
            if (status === "conflict") {
                conflicts++;
            }
            if (status === "saved") {
                learned++;
            }
        }
        if (learnedDetails) {
            store.saveDetails(details);
        }
    }
    return { learned, conflicts, learnedDetails, changedDetails };
}

type Fill = Extract<Request, { action: "fill" }>;

// A save is authorized only for this field and only after a verified site
// write. Return a commit callback so the page never sees storage options.
export function planSave(
    store: Store,
    field: Field,
    mapping: Mapping | undefined,
    request: Fill,
    boundJob?: string,
    posting?: Posting,
) {
    const { remember, jobId, value, rule } = request;
    if (!remember && !rule) {
        return;
    }
    const policy = fieldPolicy(field, mapping);
    if (rule) {
        const next = () => {
            const job = jobId && store.application(jobId);
            if (
                !request.confirmed ||
                !job ||
                remember ||
                !store.preferences().learn ||
                (boundJob && job.id !== boundJob) ||
                savedForField(field, store.answers(), job.id, mapping, job)
            ) {
                throw new AssistantError(stale);
            }
            const details = learnRule(field, job, store.readDetails(), value, rule);
            if (!details) {
                throw new AssistantError("Check the answer and current rule in My details before saving.");
            }
            return details;
        };
        next();
        return () => void store.saveDetails(next());
    }
    if (remember && jobId && boundJob && jobId !== boundJob) {
        throw new AssistantError(stale);
    }
    const job = postingForMemory(store, jobId, posting);
    if (remember && (!policy.canSave(remember, value, jobId, job) || (jobId && !job))) {
        throw new AssistantError(stale);
    }
    const target =
        remember && remember !== policy.contact
            ? memoryTarget(field, store.answers(), remember, jobId, job, policy.mapping)
            : undefined;
    const contact = remember && remember === policy.contact ? remember : undefined;
    const canReplaceContact = () => {
        if (!contact) {
            return true;
        }
        const original = store.readDetails()[contact] ?? "";
        return original === value.trim() || original === (request.replace ?? "");
    };
    if (!canReplaceContact()) {
        throw new AssistantError("Check My details before replacing this value.");
    }
    const expected = target?.previous ? memoryVersion(target.previous) : "";
    if (remember && remember !== policy.contact && (!target || (request.replace ?? "") !== expected)) {
        throw new AssistantError("Check the saved answer before replacing it.");
    }
    return () => {
        if (contact) {
            if (!canReplaceContact()) {
                throw new AssistantError(stale);
            }
            store.saveDetails({ ...store.readDetails(), [contact]: value.trim() });
        } else if (target) {
            if (remember === "job" && job) {
                store.rememberPosting(job);
            }
            store.rememberAnswer(
                target.previous?.question ?? field.label,
                value,
                policy.review,
                remember === "job" ? jobId : undefined,
                {
                    company: target.company,
                    condition: target.condition,
                    lifetime: request.lifetime,
                    expected,
                },
            );
        }
    };
}
