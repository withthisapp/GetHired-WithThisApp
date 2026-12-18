/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Application
 * @description Review
 */

import { memoryVersion, type SavedAnswer } from "@get-hired/career-profile/answers";
import { contextKind, automaticMemory, memoryAdvice, memoryTarget, rulePrompt, suggestField, type Materials } from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";
import type { Scan } from "./autofill.ts";
import type { PanelDraft } from "./state.ts";

// Both the preview count and the automatic pass use the same write plan.
export function batchValue({ field, policy, value, rule, saved }: ReturnType<typeof suggestField>, reuse?: boolean) {
    if (rule) return rule.value && reuse ? { id: field.id, value: rule.value, profile: true as const } : undefined;
    if (policy.canBatch(value, saved, undefined, reuse))
        return { id: field.id, value, memory: saved && memoryVersion(saved) };
}

export function reviewFields(scan: Scan | undefined, draft: PanelDraft, answers: SavedAnswer[], job?: Materials, details?: Details | null) {
    const { matches, edits, rows, remember } = draft;
    const settings = scan?.settings;
    const fields = scan?.fields ?? [];
    const prepared = fields.map(field => {
        const suggestion = suggestField(field, matches[field.id], edits[field.id], rows, answers, job, details, scan?.history);
        const { policy, value, saved } = suggestion;
        const prompt = job && details && settings?.learn && !saved && !policy.manual ?
            rulePrompt(field, job, details) : undefined;
        const advice = memoryAdvice(field, policy.mapping);
        const chosen = Object.hasOwn(remember, field.id);
        const automatic = settings?.learn && edits[field.id] !== undefined && !chosen;
        const proposed = automatic ? automaticMemory(field, policy, value, job, saved) : remember[field.id];
        const oldContact = proposed && proposed === policy.contact ? details?.[proposed] : undefined;
        const scope = automatic && oldContact === value.trim() ? undefined : proposed;
        const scopes = policy.memoryScopes.filter(s => policy.canSave(s, value, job?.id, job));
        const target = scope && scope !== policy.contact ?
            memoryTarget(field, answers, scope, job?.id, job, policy.mapping) : undefined;
        const previous = target?.previous;
        const options = draft.memory[field.id];
        const previousContact = oldContact && oldContact !== value.trim() ? oldContact : undefined;
        const replace = previousContact ?? (previous && memoryVersion(previous));
        const lifetime = options?.lifetime ?? previous?.lifetime ?? advice.duration;
        const blocked = !!scope && (!scopes.includes(scope) || !!replace && options?.replace !== replace);
        const save = { remember: scope, jobId: target ? job?.id : undefined, replace, lifetime: target ? lifetime : undefined };
        const automaticRule = suggestion.rule?.value && settings?.reuse && edits[field.id] === undefined;
        const skipped = suggestion.rule?.skip && settings?.reuse && edits[field.id] === undefined;
        const ask = !skipped && !automaticRule && !policy.manual && (!!prompt || !value || policy.review || !!suggestion.rule || !!saved && !policy.canBatch(value, saved, scope, settings?.reuse) || !!field.unverified ||
            edits[field.id] !== undefined);
        return { ...suggestion, prompt, ask, plan: { advice, scopes, target, save, blocked, automatic, previousContact, accepted: options?.replace === replace } };
    });
    const questions = prepared.filter(p => p.ask);
    const pending = prepared.filter(({ field, policy, saved }) => (policy.allowMatch || job && contextKind(field) &&
        field.decision?.context?.job !== job.id) && !saved && !edits[field.id]);
    const values = prepared.flatMap(item => {
        const id = item.field.id;
        if (edits[id] !== undefined || remember[id] || item.prompt) return [];
        return batchValue(item, settings?.reuse) ?? [];
    });
    const countries = [...new Set(questions.flatMap(({ rule }) => rule?.country ? [rule.country] : []))];

    return { prepared, questions, pending, values, countries };
}
