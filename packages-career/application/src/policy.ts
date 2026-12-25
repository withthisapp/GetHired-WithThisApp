/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Policy
 */

import { mayApply, type SolPermissions } from "@get-hired/career-profile";
import { letterField } from "./fields.ts";
import type { ApplicationFact } from "@get-hired/career-profile/answers";
import type { Field, Mapping, Remember } from "./fields.ts";
import { dependent, fieldPolicy, savedForField, answerFact, savedValue, type MemoryJob } from "./memory.ts";

// Optional letter controls can coexist with Next. Keep the step open for review.
export function mayAdvance(
    access: SolPermissions | undefined,
    step: {
        next?: string;
        blocked?: boolean;
        final?: boolean;
        frame?: string;
        platform?: string;
        fields: Field[];
    },
) {
    return (
        !!step.next &&
        !step.blocked &&
        !step.final &&
        mayApply(access, !!step.platform, step.frame) &&
        !(access?.letter === "preview" && step.fields.some(letterField))
    );
}

// Both the batch writer and Sol must resolve a fresh, scoped record. A
// reference is evidence of a selection, not authority to supply a value.
function resolveMemory(
    field: Field,
    rows: ApplicationFact[],
    job: MemoryJob | undefined,
    mapping: Mapping | undefined,
    version: string,
    via: "batch" | "sol",
) {
    const row = savedForField(field, rows, job?.id, mapping, job);
    if (!row) {
        return;
    }
    const fact = answerFact(row);
    if (fact.version !== version || fact.confirm || fact.issue) {
        return;
    }
    const policy = fieldPolicy(field, mapping);
    if (policy.review) {
        if (
            via !== "sol" ||
            !job ||
            fact.jobId !== job.id ||
            policy.manual ||
            field.unverified ||
            !policy.canSave("job", fact.value, job.id, job)
        ) {
            return;
        }
        return fact.value;
    }
    const value = savedValue(field, row, mapping);
    return policy.canBatch(value, row, undefined, true) ? value : undefined;
}

type Control = { field: Field; mapping?: Mapping | undefined };
type FieldAction = Control &
    (
        | { action: "user"; value: string; confirmed?: boolean | undefined }
        | { action: "rule"; value: string; expected: string | undefined; reuse: boolean; reserved: boolean }
        | { action: "local"; value: string; expected: string | undefined; reserved: boolean }
        | {
              action: "memory";
              rows: ApplicationFact[];
              job: MemoryJob | undefined;
              version: string;
              via: "batch" | "sol";
          }
        | {
              action: "sol";
              value: string;
              reserved: boolean;
              plan: Parameters<ReturnType<typeof fieldPolicy>["permitsSource"]>[0];
              selection: Parameters<ReturnType<typeof fieldPolicy>["permitsSource"]>[1];
              shown: ReadonlySet<number>;
          }
    );
type Effect =
    | {
          action: "record_fact";
          source: ApplicationFact["source"];
          meaning: ApplicationFact["meaning"];
          jobId: string | undefined;
          company: string | undefined;
          condition: string | undefined;
          expected: string | undefined;
      }
    | {
          action: "learn_rule";
          confirmed: boolean;
          enabled: boolean;
          reserved: boolean;
          job: string;
          boundJob: string | undefined;
      }
    | (Control & { action: "remember"; scope: Remember; value: string; job: MemoryJob | undefined; explicit: boolean })
    | { action: "add"; current: number; available: number; expected: number | undefined }
    | { action: "open_application" | "continue_as_guest"; approved: string; expected: string; live: string | undefined }
    | {
          action: "next_step";
          approved: string;
          enabled: boolean;
          final: boolean;
          expected: string;
          live: string | undefined;
      }
    | {
          action: "document";
          enabled: boolean;
          boundJob: string | undefined;
          job: string;
          expected: string;
          live: string | undefined;
      };

// All effectful application tools finish here. Their callers own the live
// observations. Only a resolved, current value can reach the browser.
export function authorize(input: FieldAction): string | undefined;
export function authorize(input: Effect): boolean;
export function authorize(input: FieldAction | Effect) {
    switch (input.action) {
        case "record_fact": {
            const { source, expected, meaning, jobId, company, condition } = input;
            if (source === "review" || (source === "panel") !== (expected !== undefined)) {
                return false;
            }
            if (jobId) {
                return !company;
            }
            return (
                meaning.purpose !== "applicant" &&
                meaning.context !== "posting" &&
                meaning.context !== "dependent" &&
                (meaning.context !== "employer" || !!company) &&
                (meaning.context !== "location" || !!condition)
            );
        }
        case "learn_rule":
            return (
                input.confirmed && input.enabled && !input.reserved && (!input.boundJob || input.boundJob === input.job)
            );
        case "add":
            return (
                input.current < input.available && (input.expected === undefined || input.expected === input.current)
            );
        case "continue_as_guest":
        case "open_application":
            return input.approved === input.action && !!input.expected && input.live === input.expected;
        case "next_step":
            return (
                input.enabled &&
                !input.final &&
                input.approved === input.action &&
                !!input.expected &&
                input.live === input.expected
            );
        case "document":
            return (
                input.enabled &&
                !!input.boundJob &&
                input.job === input.boundJob &&
                !!input.expected &&
                input.live === input.expected
            );
        case "memory":
            return resolveMemory(input.field, input.rows, input.job, input.mapping, input.version, input.via);
        case "remember": {
            const { field, mapping, value } = input;
            return (
                (input.explicit || (field.retention ?? field.decision?.retention)?.scope !== "skip") &&
                fieldPolicy(field, mapping).canSave(input.scope, value, input.job?.id, input.job)
            );
        }
        case "user":
            return fieldPolicy(input.field, input.mapping).canFill(input.value, input.confirmed)
                ? input.value
                : undefined;
        case "rule":
            return input.reuse &&
                !input.reserved &&
                !input.field.unverified &&
                !input.field.siteOnly &&
                !input.field.ambiguous &&
                input.value &&
                input.expected === input.value
                ? input.value
                : undefined;
        case "local":
            return !input.reserved &&
                input.value === input.expected &&
                fieldPolicy(input.field, input.mapping).canBatch(input.value)
                ? input.value
                : undefined;
        case "sol": {
            const { field, mapping, value } = input;
            const policy = fieldPolicy(field, mapping);
            if (input.reserved || !policy.permitsSource(input.plan, input.selection, input.shown)) {
                return;
            }
            const source = input.selection.source;
            if (
                source === "experience" &&
                (field.kind !== "select" ||
                    !field.options.some((o) => o.text === value) ||
                    /^(no|false|none|never)\b|^\d/i.test(value))
            ) {
                return;
            }
            if (source === "narrative") {
                if (!["text", "textarea"].includes(field.kind)) {
                    return;
                }
                if (dependent(field)) {
                    return field.prerequisite?.affirmative && policy.canFill(value) ? value : undefined;
                }
                if (!policy.allowDraft) {
                    return;
                }
            }
            return policy.canBatch(value) ? value : undefined;
        }
    }
}
