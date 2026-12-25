/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Review
 */

import { memoryVersion, type ApplicationFact } from "@get-hired/career-profile/answers";
import {
    contextKind,
    countryRecord,
    countryName,
    sponsorship,
    automaticMemory,
    memoryAdvice,
    memoryTarget,
    rulePrompt,
    suggestField,
    type Materials,
    type MemoryJob,
} from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";
import type { Scan, ApplicationDraft } from "./state.ts";

// Both the preview count and the automatic pass use the same write plan.
export function batchValue({ field, policy, value, rule, saved }: ReturnType<typeof suggestField>, reuse?: boolean) {
    if (rule) {
        return !saved && rule.value && reuse ? { id: field.id, value: rule.value, profile: true as const } : undefined;
    }
    if (policy.canBatch(value, saved, undefined, reuse)) {
        return { id: field.id, value, memory: saved && memoryVersion(saved) };
    }

    return undefined;
}

type Suggestion = ReturnType<typeof suggestField>;

function memoryPlan(
    { field, policy, value, saved }: Suggestion,
    { remember, edits, memory }: Pick<ApplicationDraft, "remember" | "edits" | "memory">,
    learn: boolean | undefined,
    answers: ApplicationFact[],
    job?: MemoryJob,
    details?: Details | null,
) {
    const advice = memoryAdvice(field, policy.mapping);
    const chosen = Object.hasOwn(remember, field.id);
    const automatic = learn && edits[field.id] !== undefined && !chosen;
    const defaultScope = learn ? automaticMemory(field, policy, undefined, job, saved) : undefined;
    const proposed =
        automatic && defaultScope && policy.canSave(defaultScope, value, job?.id, job)
            ? defaultScope
            : remember[field.id];
    const oldContact = proposed && proposed === policy.contact ? details?.[proposed] : undefined;
    const scope = !learn || (automatic && oldContact === value.trim()) ? undefined : proposed;
    const scopes = learn ? policy.memoryScopes.filter((s) => policy.canSave(s, value, job?.id, job)) : [];
    const target =
        scope && scope !== policy.contact
            ? memoryTarget(field, answers, scope, job?.id, job, policy.mapping)
            : undefined;
    const previous = target?.previous;
    const options = memory[field.id];
    const previousContact = oldContact && oldContact !== value.trim() ? oldContact : undefined;
    const replace = previousContact ?? (previous && memoryVersion(previous));
    const lifetime = options?.lifetime ?? previous?.lifetime ?? advice.duration;
    const blocked = !!scope && (!scopes.includes(scope) || (!!replace && options?.replace !== replace));
    const save = {
        remember: scope,
        jobId: target ? job?.id : undefined,
        replace,
        lifetime: target ? lifetime : undefined,
    };
    return {
        advice,
        defaultScope,
        scopes,
        target,
        save,
        blocked,
        automatic,
        previousContact,
        accepted: options?.replace === replace,
    };
}

function needsReview(
    { field, policy, value, saved, rule }: Suggestion,
    plan: ReturnType<typeof memoryPlan>,
    edited: boolean,
    prompted: boolean,
    reuse?: boolean,
) {
    if (policy.manual || (!saved && !edited && reuse && (rule?.skip || rule?.value))) {
        return false;
    }
    return (
        prompted ||
        edited ||
        !value ||
        policy.review ||
        !!rule ||
        !!field.unverified ||
        (!!saved && !policy.canBatch(value, saved, plan.save.remember, reuse))
    );
}

// Broad locations such as "Canada or United States" have no single
// jurisdiction. Offer a labelled, local choice for explicit review only.
function reviewChoices(item: Suggestion, details?: Details | null, job?: Materials) {
    const { field, policy } = item;
    if (!details || policy.manual || item.value || item.saved || field.section || field.unverified) {
        return [];
    }
    if (policy.contact === "workLocation" && details.city && details.region && field.kind === "text") {
        return [{ label: "Use current city", value: [details.city, details.region].join(", ") }];
    }
    if (
        !job ||
        !policy.review ||
        contextKind(field) !== "sponsor" ||
        !/^will you (?:now or (?:at any time )?in the future )?require (?:employment )?visa sponsorship(?: now or in the future)?\?$/i.test(
            field.label,
        ) ||
        !/\bnow or\b/i.test(field.label) ||
        field.group ||
        (field.help && !/^select[.… ]*$/i.test(field.help))
    ) {
        return [];
    }
    return (details.eligibility ?? []).flatMap((entry) => {
        const country = countryName(entry.country);
        if (!job.location?.toLowerCase().includes(country.toLowerCase())) {
            return [];
        }
        const { row, issue } = countryRecord(details, country, job.employer);
        if (issue || !row || row !== entry) {
            return [];
        }
        const { value } = sponsorship(row);
        return value ? [{ label: country + " · " + value, value }] : [];
    });
}

export function reviewFields(
    scan: Scan | undefined,
    draft: ApplicationDraft,
    answers: ApplicationFact[],
    job?: Materials,
    details?: Details | null,
) {
    const { matches, edits, rows, remember } = draft;
    const settings = scan?.settings;
    const fields = scan?.fields ?? [];
    const memoryJob = job ?? scan?.memoryJob;
    const prepared = fields.map((field) => {
        const suggestion = suggestField(
            field,
            matches[field.id],
            edits[field.id],
            rows,
            answers,
            job,
            details,
            scan?.history,
            memoryJob,
        );
        const { policy, saved } = suggestion;
        const prompt =
            job && details && settings?.learn && !saved && !policy.manual ? rulePrompt(field, job, details) : undefined;

        const plan = memoryPlan(suggestion, draft, settings?.learn, answers, memoryJob, details);
        const ask = needsReview(suggestion, plan, edits[field.id] !== undefined, !!prompt, settings?.reuse);
        const choices = edits[field.id] === undefined ? reviewChoices(suggestion, details, job) : [];
        return { ...suggestion, prompt, ask, plan, choices };
    });
    const questions = prepared.filter((p) => p.ask);
    const pending = prepared.filter(
        ({ field, policy, saved }) =>
            (policy.allowMatch || (job && contextKind(field) && field.decision?.context?.job !== job.id)) &&
            !saved &&
            edits[field.id] === undefined &&
            !Object.hasOwn(remember, field.id),
    );
    const values = prepared.flatMap((item) => {
        const id = item.field.id;
        if (edits[id] !== undefined || Object.hasOwn(remember, id) || item.prompt) {
            return [];
        }
        return batchValue(item, settings?.reuse) ?? [];
    });
    const countries = [...new Set(questions.flatMap(({ rule }) => (rule?.country ? [rule.country] : [])))];

    return { prepared, questions, pending, values, countries };
}

export type FieldReview = ReturnType<typeof reviewFields>;

export type ReviewedField = FieldReview["prepared"][number];

export function filterReview(
    prepared: FieldReview["prepared"],
    filter: string,
    { edits, remember }: Pick<ApplicationDraft, "edits" | "remember">,
    confirmRequired = false,
) {
    const shown = prepared
        .filter((p) => {
            if (filter === "questions") {
                return p.ask;
            }
            if (filter === "required") {
                return p.field.required;
            }
            if (filter === "site") {
                return p.policy.manual;
            }
            if (filter === "answers") {
                return !p.policy.manual;
            }
            return true;
        })
        .sort((a, b) => Number(!!b.field.required) - Number(!!a.field.required));
    const edited = shown.filter(
        ({ field, policy, value, prompt }) =>
            (!prompt || Object.hasOwn(remember, field.id)) &&
            edits[field.id] !== undefined &&
            policy.canFill(value, confirmRequired && !!field.required),
    );

    return { shown, edited };
}

export function chooseHistoryRow(
    { edits, rows }: Pick<ApplicationDraft, "edits" | "rows">,
    prepared: Pick<ReviewedField, "group" | "field">[],
    group: string,
    selection: number,
) {
    // Clear every answer tied to the old history entry, even when filters hide it.
    const next = { ...edits };
    for (const p of prepared) {
        if (p.group === group) {
            delete next[p.field.id];
        }
    }
    return { rows: { ...rows, [group]: selection }, edits: next };
}
