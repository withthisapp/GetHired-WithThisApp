/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Memory
 */

import { memoryVersion } from "@get-hired/career-profile/answers";
import {
    automaticMemory,
    fieldPolicy,
    learnRule,
    memoryAdvice,
    memoryTarget,
    savedForField,
    type Field,
    type Mapping,
} from "@get-hired/career-application";
import { redact, type Request } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import type { openCareerStore } from "@get-hired/career-storage";

type Store = ReturnType<typeof openCareerStore>;

export function learnSiteChanges(
    store: Store,
    entries: { field: Field; value: string }[],
    matches?: Map<string, Mapping>,
    jobId?: string,
) {
    let learned = 0,
        conflicts = 0,
        learnedDetails = false,
        changedDetails = false;
    if (entries.length && store.preferences().learn) {
        const job = jobId ? store.application(jobId) : undefined;
        const details = store.readDetails();
        for (const { field, value } of entries) {
            const policy = fieldPolicy(field, matches?.get(field.id));
            const answers = store.answers();
            const saved = savedForField(field, answers, job?.id, policy.mapping, job);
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
export function planSave(store: Store, field: Field, mapping: Mapping | undefined, request: Fill, boundJob?: string) {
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
    const job = jobId ? store.application(jobId) : undefined;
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
