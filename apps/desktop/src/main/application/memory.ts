/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Memory
 */

import { memoryVersion, literalMeaning } from "@get-hired/career-profile/answers";
import {
    automaticMemory,
    authorize,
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
    type Note = {
        jobId: string | undefined;
        retention?: Retention;
        origin?: MemoryOrigin;
        meaning?: NonNullable<Field["meaning"]>;
    };
    const key = (field: Field, scan: Step) => fieldKey(field, JSON.stringify([scan.step, scan.frame]));
    const skip: Retention = { scope: "skip", lifetime: "always" };
    const notes = new Map<string, Map<string, Note>>();
    const repeated = new Set<string>();
    // Migrate the unique in-page note across a verified replacement. Once
    // duplicates appear, only the same control may recover its own note.
    function remember(field: Field, scan: Step, note: Note) {
        const identity = key(field, scan);
        const group = notes.get(identity) ?? new Map<string, Note>();
        const previous = group.get(field.id);
        if (note.origin && previous?.jobId === note.jobId && previous?.retention) {
            note.retention = previous.retention;
        }
        if (field.meaning) {
            note.meaning = field.meaning;
        }
        group.set(field.id, note);
        notes.set(identity, group);
    }
    return {
        observe(fields: Field[], scan: Step) {
            const seen = new Set<string>();
            for (const field of fields) {
                const identity = key(field, scan);
                if (seen.has(identity)) {
                    repeated.add(identity);
                }
                seen.add(identity);
            }
            for (const field of fields) {
                const identity = key(field, scan);
                const group = notes.get(identity);
                if (!group || repeated.has(identity) || group.size !== 1 || group.has(field.id)) {
                    continue;
                }
                const previous = group.values().next().value;
                if (previous) {
                    notes.set(identity, new Map([[field.id, previous]]));
                }
            }
        },
        plan(field: Field, scan: Step, jobId: string | undefined, retention: Retention) {
            remember(field, scan, { jobId, retention });
        },
        reused(field: Field, scan: Step, jobId: string | undefined, origin: MemoryOrigin) {
            remember(field, scan, { jobId, origin });
        },
        restore(field: Field, scan: Step, jobId: string | undefined) {
            if (field.decision?.meaning) {
                field.meaning = field.decision.meaning;
            }
            const identity = key(field, scan);
            const group = notes.get(identity);
            const ambiguous = repeated.has(identity) || (group?.size ?? 0) > 1;
            if (ambiguous) {
                field.ambiguous = true;
            }
            // Only an unambiguous replacement may inherit a prior decision.
            const note = group?.get(field.id) ?? (!ambiguous ? group?.values().next().value : undefined);
            if (!note || note.jobId !== jobId) {
                if (ambiguous || note) {
                    field.retention = skip;
                }
                return;
            }
            if (note.meaning) {
                field.meaning = note.meaning;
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
    if (entries.length && store.permissions().learn) {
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
            if (
                !scope ||
                !authorize({ action: "remember", field, mapping: policy.mapping, scope, value, job, explicit: false })
            ) {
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
            const status = store.recordFact({
                question: target.previous?.question ?? field.label,
                answer: value,
                source: "site",
                meaning:
                    target.previous?.meaning ?? field.meaning ?? field.decision?.meaning ?? literalMeaning(field.label),
                review: target.review,
                jobId: scope === "job" ? job?.id : undefined,
                company: target.company,
                condition: target.condition,
                lifetime: memoryAdvice(field, policy.mapping).duration,
            });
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
    function checkLearning() {
        if (!store.permissions().learn) {
            throw new AssistantError("Learning is off. Fill this answer without saving.");
        }
    }
    checkLearning();
    const policy = fieldPolicy(field, mapping);
    if (rule) {
        const next = () => {
            const job = jobId && store.application(jobId);
            if (
                !job ||
                remember ||
                !authorize({
                    action: "learn_rule",
                    confirmed: !!request.confirmed,
                    enabled: !!store.permissions().learn,
                    reserved: !!savedForField(field, store.answers(), job.id, mapping, job),
                    job: job.id,
                    boundJob,
                })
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
    if (
        remember &&
        (!authorize({
            action: "remember",
            field,
            mapping: policy.mapping,
            scope: remember,
            value,
            job,
            explicit: true,
        }) ||
            (jobId && !job))
    ) {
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
        checkLearning();
        if (contact) {
            if (!canReplaceContact()) {
                throw new AssistantError(stale);
            }
            store.saveDetails({ ...store.readDetails(), [contact]: value.trim() });
        } else if (target) {
            if (remember === "job" && job) {
                store.rememberPosting(job);
            }
            store.recordFact(
                {
                    question: target.previous?.question ?? field.label,
                    answer: value,
                    source: "panel",
                    meaning:
                        target.previous?.meaning ??
                        field.meaning ??
                        field.decision?.meaning ??
                        literalMeaning(field.label),
                    review: target.review,
                    jobId: remember === "job" ? jobId : undefined,
                    company: target.company,
                    condition: target.condition,
                    lifetime: request.lifetime ?? memoryAdvice(field, policy.mapping).duration,
                },
                expected,
            );
        }
    };
}
