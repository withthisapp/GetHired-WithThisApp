/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Memory
 */

import { contactLimit } from "@get-hired/career-profile";
import { defaultLifetime, memoryIssue, questionKey, type SavedAnswer } from "@get-hired/career-profile/answers";
import {
    contactMapping,
    contextKind,
    direct,
    historyColumn,
    jobPreference,
    jobQuestion,
    letterField,
    localMapping,
    privacy,
    questionnaireField,
    skillMenu,
    suggestedValue,
    type Field,
    type Mapping,
    type Remember,
} from "./fields.ts";

type Context = { employer: string; location?: string | undefined };
export type MemoryJob = Context & { id: string };

export function companyKey(job?: Context) {
    const employer = job?.employer.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    return employer && !/^(unknown|company|confidential|n\/a|employer|undisclosed)$/.test(employer)
        ? employer
        : undefined;
}

function locationBound(text: string) {
    return /\b(relocat\w*|commut\w*|hybrid|on[ -]?site|in[ -]?office|(?<!microsoft )office|remote|travel|work location|days? (per|a|each) week)\b|通勤|搬迁|到岗|出差|远程/i.test(
        text,
    );
}

// Keep context local. A different office, schedule or qualifying instruction
// must not inherit a generic yes/no answer, even if the label is identical.
export function answerCondition(field: Field, job?: Context, jobOnly = false) {
    const parts = [field.group, field.help]
        .filter(Boolean)
        .map((s) => questionKey(s!))
        .filter((s) => s && s !== questionKey(field.label));
    if (field.prerequisite) {
        if (!jobOnly || !field.prerequisite.affirmative) {
            return;
        }
        parts.unshift(questionKey(field.prerequisite.question) + " = yes");
    }
    if (!jobOnly && locationBound([field.label, ...parts].join(" "))) {
        if (!job?.location?.trim()) {
            return undefined;
        }
        parts.unshift(questionKey(job.location));
    }
    return parts.join(" · ");
}

// Also serialized into the page inspector. Never infer a positive condition
// from a negative, alternative or ambiguous branch.
export function affirmativeFollowUp(label: string) {
    return (
        /^(?:if (?:yes|so|you (?:did|have|are|do|were))\b|如(?:选|果选择)是)/i.test(label) &&
        !/\b(?:not|never|no|or)\b|n['’]t\b/i.test(label)
    );
}

// A follow-up without its preceding answer has no standalone meaning.
export function dependent(field: Pick<Field, "label" | "group" | "help" | "decision">) {
    return (
        field.decision?.scope === "dependent" ||
        affirmativeFollowUp(field.label) ||
        /^if\b|\bif (?:yes|no|so|other|selected)\b|other[,: ]+please specify|如(?:选|果选择)[是否]/i.test(
            [field.label, field.group, field.help].join(" "),
        )
    );
}

// Conditional memories require the same job and a fresh affirmative
// selection on the preceding question. They never enter semantic search.
function boundFollowUp(field: Field) {
    return (
        !!field.prerequisite?.affirmative &&
        !privacy(field) &&
        !privacy({ label: field.prerequisite.question }) &&
        !field.section &&
        !field.custom &&
        !field.unverified &&
        !letterField(field) &&
        !field.appendable &&
        (field.kind === "text" || field.kind === "textarea")
    );
}

export function semanticCandidate(item: SavedAnswer) {
    return (
        !item.review &&
        !item.jobId &&
        !item.company &&
        !item.condition &&
        !memoryIssue(item) &&
        !dependent({ label: item.question }) &&
        !locationBound(item.question) &&
        !jobQuestion(item.question) &&
        !privacy({ label: item.question })
    );
}

// Only an explicit change of calendar weeks to days (or the inverse) can
// be computed here. Business days and rounded durations need an applicant.
export function comparisonKind(field: Field, question: string): "equivalent" | "convertible" | undefined {
    if (dependent(field) || jobQuestion(field.label) || answerCondition(field) !== "" || privacy(field)) {
        return;
    }
    const units = (label: string) =>
        Array.from(
            label.toLowerCase().matchAll(/\b(hour|day|week|month|year)s?\b|小时|天|周|月|年/g),
            (match) => match[1] ?? match[0],
        )
            .sort()
            .join(",");
    const from = units(question),
        to = units(field.label);
    const business = /business|working|workdays?|weekdays?|工作日/i;
    if (business.test(question) !== business.test(field.label)) {
        return;
    }
    if (from === to) {
        return "equivalent";
    }
    if (
        !["text", "number", "select"].includes(field.kind) ||
        /business|working|workdays?|weekdays?|per (day|week)|工作日/i.test(question + " " + field.label)
    ) {
        return;
    }
    if ((from === "week" && to === "day") || (from === "day" && to === "week")) {
        return "convertible";
    }

    return undefined;
}

export function savedValue(field: Field, saved: SavedAnswer, mapping?: Mapping) {
    if (questionKey(saved.question) === questionKey(field.label)) {
        return suggestedValue(field, saved.answer);
    }
    if (typeof mapping !== "object" || mapping.answerId !== saved.id || !semanticCandidate(saved)) {
        return "";
    }
    const kind = comparisonKind(field, saved.question);
    if (!mapping.convert) {
        return kind === "equivalent" ? suggestedValue(field, saved.answer) : "";
    }
    if (kind !== "convertible" || !/^\d+$/.test(saved.answer.trim())) {
        return "";
    }
    const count = Number(saved.answer);
    const result = /\bweeks?\b/i.test(saved.question) ? count * 7 : count / 7;
    return Number.isSafeInteger(count) && Number.isSafeInteger(result) ? suggestedValue(field, String(result)) : "";
}

export function memoryTarget(
    field: Field,
    answers: SavedAnswer[],
    scope: Remember,
    jobId?: string,
    job?: Context,
    mapping?: Mapping,
) {
    const condition = answerCondition(field, job, scope === "job");
    const company = scope === "company" ? companyKey(job) : undefined;
    if (condition === undefined || (scope === "company" && !company) || (scope === "job" && !jobId)) {
        return;
    }
    const review = privacy(field) === "review";
    const key = questionKey(field.label);
    const exact = answers.find(
        (a) =>
            a.review === review &&
            questionKey(a.question) === key &&
            a.jobId === (scope === "job" ? jobId : undefined) &&
            a.company === company &&
            (a.condition ?? "") === condition,
    );
    const semantic =
        scope === "shared" && typeof mapping === "object"
            ? answers.find(
                  (a) =>
                      a.id === mapping.answerId &&
                      semanticCandidate(a) &&
                      !mapping.convert &&
                      comparisonKind(field, a.question) === "equivalent",
              )
            : undefined;
    return { company, condition, previous: exact ?? semantic };
}

export function savedForField(field: Field, answers: SavedAnswer[], jobId?: string, mapping?: Mapping, job?: Context) {
    const contact = contactMapping(mapping);
    if (
        field.appendable ||
        letterField(field) ||
        questionnaireField(field) ||
        mapping === "manual" ||
        (dependent(field) && !boundFollowUp(field)) ||
        field.section ||
        privacy(field) === "manual" ||
        skillMenu(field) ||
        (contact && !jobPreference(contact))
    ) {
        return;
    }
    const specific = memoryTarget(field, answers, "job", jobId)?.previous;
    if (specific || dependent(field)) {
        return specific;
    }
    if (
        field.decision?.scope === "job" ||
        mapping === "question" ||
        mapping === "jobPreference" ||
        jobQuestion(field.label) ||
        (privacy(field) === "review" && /visa|sponsor|work|permit|授权|许可|签证/i.test(field.label))
    ) {
        return;
    }
    const company = memoryTarget(field, answers, "company", jobId, job)?.previous;
    if (company) {
        return company;
    }
    if (contact || field.decision?.scope === "company" || mapping === "companyPreference") {
        return;
    }
    const shared = memoryTarget(field, answers, "shared", jobId, job, mapping)?.previous;
    if (shared) {
        return shared;
    }
    // A converted suggestion can be read but never edited in the original unit.
    if (typeof mapping === "object" && mapping.convert) {
        return answers.find((item) => item.id === mapping.answerId && !!savedValue(field, item, mapping));
    }

    return undefined;
}

// Only complete choices can rule out other answers. A searchable or
// virtualized menu may be showing just the first two results.
export function unmappedYesNo(field: Field) {
    return (
        field.kind === "select" &&
        (field.control === "radio" || (field.control === "dropdown" && !field.custom)) &&
        !field.virtual &&
        !field.section &&
        !field.questionnaire &&
        !contextKind(field) &&
        !localMapping(field) &&
        field.options.length === 2 &&
        ["yes", "no"].every((answer) => field.options.some((o) => o.text.trim().toLowerCase() === answer))
    );
}

export function memoryAdvice(field: Field, mapping?: Mapping) {
    const contact = contactMapping(mapping);
    const decision = field.decision;
    const duration =
        field.retention?.lifetime ??
        decision?.lifetime ??
        (mapping === "temporaryPreference" ? "90" : defaultLifetime(field.label));
    let scope: Remember;
    if (
        privacy(field) ||
        jobQuestion(field.label) ||
        mapping === "jobPreference" ||
        mapping === "question" ||
        contact === "source" ||
        contact === "referrer" ||
        dependent(field) ||
        field.retention?.scope === "job" ||
        decision?.scope === "job" ||
        (!decision?.scope &&
            !field.retention &&
            (!mapping || mapping === "ask") &&
            (field.kind === "textarea" || unmappedYesNo(field)))
    ) {
        scope = "job";
    } else if (
        mapping === "companyPreference" ||
        field.retention?.scope === "company" ||
        decision?.scope === "company" ||
        locationBound(field.label) ||
        contact === "workLocation"
    ) {
        scope = "company";
    } else {
        scope = contact ?? "shared";
    }
    let reason;
    if (scope === "company") {
        reason = "Workplace or employer-specific preference";
    } else if (scope === "job") {
        reason = "Depends on this application";
    } else if (contact) {
        reason = "Personal details";
    } else if (duration !== "always") {
        reason = "May change over time";
    } else if (mapping === "fact") {
        reason = "Reusable fact";
    } else {
        reason = "General preference";
    }
    return { scope, reason, duration, skip: field.retention?.scope === "skip" };
}

// Panel edits and trusted site changes use the same decision. Never widen a
// scoped answer just because the job or its employer could not be identified.
export function automaticMemory(
    field: Field,
    policy: ReturnType<typeof fieldPolicy>,
    value: string | undefined,
    job?: MemoryJob,
    saved?: SavedAnswer,
) {
    if (
        (dependent(field) && !boundFollowUp(field)) ||
        (!saved && field.retention?.scope === "skip") ||
        policy.manual ||
        policy.review ||
        field.unverified ||
        (typeof policy.mapping === "object" && policy.mapping.confirm)
    ) {
        return;
    }
    const advice = memoryAdvice(field, policy.mapping);
    let preferred: Remember;
    if (saved) {
        if (saved.jobId) {
            preferred = "job";
        } else if (saved.company) {
            preferred = "company";
        } else {
            preferred = "shared";
        }
    } else {
        preferred = advice.scope;
    }
    // Offer the same scope in an empty editor and after a verified edit.
    const allowed = (scope: Remember) =>
        value === undefined ? policy.canRemember(scope, job?.id, job) : policy.canSave(scope, value, job?.id, job);
    if (allowed(preferred)) {
        return preferred;
    }
    if (preferred === "company" && allowed("job")) {
        return "job";
    }

    return undefined;
}

// Resolve from the current field on every write. A model can narrow the
// available actions, but it cannot relax a local restriction.
export function fieldPolicy(field: Field, match?: Mapping) {
    const local = localMapping(field);
    const fixed = direct(field, local);
    // Instructions or a surrounding question may change what a familiar
    // history label means. Leave those fields eligible for classification.
    const knownColumn = !field.help && !field.group && historyColumn(field);
    let mapping: Mapping | undefined;
    if (questionnaireField(field) && privacy(field) !== "manual") {
        mapping = "ask";
    } else if (
        !privacy(field) &&
        !field.section &&
        field.kind === "textarea" &&
        /^additional information$/i.test(field.label)
    ) {
        mapping = "question";
    } else if (fixed) {
        mapping = local;
    } else if (dependent(field)) {
        mapping = "ask";
    } else {
        mapping = match ?? local;
    }
    const protectedField = privacy(field);
    const review = protectedField === "review" && !field.section;
    const manual = (mapping === "manual" && !review) || (field.kind === "select" && mapping === "question");
    const contact = contactMapping(mapping);
    const skill = skillMenu(field);
    // Dedicated letters have their own job, review and freshness checks.
    const letter = letterField(field);
    const allowAI = !letter && !field.section && !protectedField && !manual && !fixed;
    const allowDraft = allowAI && field.kind !== "select" && (mapping === "question" || !mapping);
    const memoryScopes: Remember[] = [];
    if (dependent(field) && boundFollowUp(field) && !manual) {
        memoryScopes.push("job");
    }
    if (
        !letter &&
        !field.appendable &&
        !questionnaireField(field) &&
        !field.section &&
        !manual &&
        !skill &&
        !dependent(field)
    ) {
        if (contact) {
            memoryScopes.push(contact);
            if (jobPreference(contact)) {
                if (!jobQuestion(field.label)) {
                    memoryScopes.push("company");
                }
                memoryScopes.push("job");
            }
        } else {
            if (!jobQuestion(field.label) && !review && mapping !== "jobPreference") {
                memoryScopes.push("company");
            }
            if (
                !jobQuestion(field.label) &&
                mapping !== "jobPreference" &&
                !(review && /visa|sponsor|work|permit|授权|许可|签证/i.test(field.label))
            ) {
                memoryScopes.push("shared");
            }
            memoryScopes.push("job");
        }
    }
    const limit = Math.min(5000, field.limit ?? 5000);
    function valid(value: string) {
        if (!value.trim() || value.length > limit) {
            return false;
        }
        if (field.kind === "select") {
            if (!field.custom) {
                return field.options.filter((option) => option.text === value).length === 1;
            }
            return !!suggestedValue(field, value);
        }
        return suggestedValue(field, value) === value.trim();
    }
    function canRemember(scope: Remember, jobId?: string, job?: Context) {
        return (
            (field.decision?.scope !== "job" || scope === "job") &&
            (field.decision?.scope !== "company" || scope === "company" || scope === "job") &&
            memoryScopes.includes(scope) &&
            (scope !== "job" || !!jobId) &&
            (scope !== "company" || (!!jobId && !!companyKey(job))) &&
            ((scope !== "shared" && scope !== "company") || answerCondition(field, job) !== undefined)
        );
    }
    return {
        canRemember,
        mapping,
        contact,
        skill,
        manual,
        review,
        memoryScopes,
        allowMatch:
            !letter &&
            !field.appendable &&
            !questionnaireField(field) &&
            mapping !== "question" &&
            !match &&
            !fixed &&
            !knownColumn &&
            !protectedField &&
            !skill &&
            !field.decision &&
            !dependent(field),
        allowDraft,
        showDraft: allowDraft && (mapping === "question" || field.kind === "textarea"),
        canSave(scope: Remember, value: string, jobId?: string, job?: Context) {
            return canRemember(scope, jobId, job) && valid(value) && (!contact || value.length <= contactLimit);
        },
        canFill(value: string, confirmed = false) {
            return !manual && (!review || confirmed) && valid(value);
        },
        canBatch(value: string, saved?: SavedAnswer, pending?: Remember, reuse = false) {
            if (letter || (typeof mapping === "object" && (mapping.confirm || !saved))) {
                return false;
            }
            if (saved) {
                if (
                    !reuse ||
                    saved.review ||
                    memoryIssue(saved) ||
                    (dependent(field) &&
                        (!boundFollowUp(field) ||
                            !saved.jobId ||
                            saved.condition !== answerCondition(field, undefined, true))) ||
                    savedValue(field, saved, mapping) !== value
                ) {
                    return false;
                }
                if (field.kind === "number" && !/^-?\d+(\.\d+)?$/.test(value)) {
                    return false;
                }
            }
            // Category uncertainty cannot invalidate an independently verified
            // exact answer. Unmatched values still require an explicit edit.
            return (
                (mapping !== "ask" || (!!saved && questionKey(saved.question) === questionKey(field.label))) &&
                !field.appendable &&
                !manual &&
                !review &&
                !pending &&
                !field.unverified &&
                valid(value)
            );
        },
    };
}

// Keep resolved mappings with the local executor and respect prior review decisions.
export function canSolve(field: Field, match?: Mapping) {
    if (match && match !== "question" && match !== "fact") {
        return false;
    }
    const policy = fieldPolicy(field, match);
    return (
        !privacy(field) &&
        !policy.manual &&
        !policy.skill &&
        (!policy.contact || (policy.allowMatch && !jobPreference(policy.contact))) &&
        !field.section &&
        !field.questionnaire &&
        !field.unverified &&
        !field.appendable &&
        !letterField(field) &&
        !contextKind(field) &&
        !field.custom &&
        (field.kind === "text" ||
            field.kind === "textarea" ||
            field.kind === "number" ||
            field.kind === "url" ||
            (field.kind === "select" &&
                field.options.length > 0 &&
                !field.virtual &&
                (field.control === "radio" || field.control === "dropdown")))
    );
}
