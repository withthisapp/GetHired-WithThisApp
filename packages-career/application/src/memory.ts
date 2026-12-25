/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Memory
 */

import { contactLimit } from "@get-hired/career-profile";
import { memoryIssue, memoryVersion, questionKey, type ApplicationFact } from "@get-hired/career-profile/answers";
import {
    contactMapping,
    contextKind,
    direct,
    historyColumn,
    jobPreference,
    letterField,
    documentTarget,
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

function contextOf(field: Pick<Field, "meaning" | "decision">) {
    return (field.meaning ?? field.decision?.meaning)?.context;
}
function jobBound(field: Field) {
    return contextOf(field) === "posting" || contextOf(field) === "dependent";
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
    if (!jobOnly && contextOf(field) === "location") {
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
export function dependent(field: Pick<Field, "label" | "group" | "help" | "decision" | "meaning">) {
    return (
        contextOf(field) === "dependent" ||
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

// The saved record is the evidence. Scope, validity and provenance are
// derived from that record, never from model text or a renderer-supplied value.
export function answerFact(item: ApplicationFact) {
    const scope = item.company ? ("company" as const) : ("shared" as const);
    return {
        id: item.id,
        version: memoryVersion(item),
        source: item.source,
        meaning: item.meaning,
        question: item.question,
        value: item.answer,
        scope: item.jobId ? ("job" as const) : scope,
        jobId: item.jobId,
        company: item.company,
        condition: item.condition,
        updated: item.updated,
        lifetime: item.lifetime,
        issue: memoryIssue(item),
        confirm: item.review,
    };
}
export function scopedFacts(items: ApplicationFact[], job: MemoryJob | undefined) {
    if (!job) {
        return [];
    }
    return items.filter(
        (a) =>
            !a.review &&
            !memoryIssue(a) &&
            a.meaning.purpose !== "literal" &&
            !dependent({ label: a.question }) &&
            privacy({ label: a.question }) !== "manual" &&
            (a.jobId === job.id || (!!a.company && a.company === companyKey(job))),
    );
}

// The interpretation pass and writing pass must agree on the same fact.
// Even an approved paraphrase cannot change its binding or qualifications.
function matchesMeaning(f: Field, item: ApplicationFact) {
    const meaning = f.meaning;
    if (
        !meaning ||
        meaning.context !== item.meaning.context ||
        meaning.purpose !== item.meaning.purpose ||
        meaning.purpose === "literal" ||
        dependent(f)
    ) {
        return false;
    }
    const constraints = (m: typeof meaning) =>
        JSON.stringify(m.qualifiers.map((q) => [questionKey(q.name), questionKey(q.value)]).sort());
    return constraints(meaning) === constraints(item.meaning);
}

export function semanticCandidate(item: ApplicationFact) {
    return (
        !item.review &&
        item.meaning.purpose !== "applicant" &&
        !item.jobId &&
        !item.company &&
        !item.condition &&
        !memoryIssue(item) &&
        !dependent({ label: item.question }) &&
        item.meaning.context === "general" &&
        !privacy({ label: item.question })
    );
}

// Only an explicit change of calendar weeks to days (or the inverse) can
// be computed here. Business days and rounded durations need an applicant.
export function comparisonKind(field: Field, question: string): "equivalent" | "convertible" | undefined {
    if (dependent(field) || jobBound(field) || answerCondition(field) !== "" || privacy(field)) {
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

export function savedValue(field: Field, saved: ApplicationFact, mapping?: Mapping) {
    if (questionKey(saved.question) === questionKey(field.label)) {
        return suggestedValue(field, saved.answer);
    }
    if (
        typeof mapping === "object" &&
        mapping.equivalent &&
        mapping.version === memoryVersion(saved) &&
        mapping.answerId === saved.id &&
        matchesMeaning(field, saved)
    ) {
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
    answers: ApplicationFact[],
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
    const find = (confirm: boolean, context: string) =>
        answers.find(
            (a) =>
                a.review === confirm &&
                questionKey(a.question) === key &&
                a.jobId === (scope === "job" ? jobId : undefined) &&
                a.company === company &&
                (a.condition ?? "") === context,
        );
    const exact = find(review, condition);
    const equivalent = (context: string) => {
        if (scope === "shared" || typeof mapping !== "object" || !mapping.equivalent || !job || !jobId) {
            return;
        }
        return answers.find(
            (item) =>
                item.id === mapping.answerId &&
                mapping.version === memoryVersion(item) &&
                !item.review &&
                !memoryIssue(item) &&
                item.jobId === (scope === "job" ? jobId : undefined) &&
                item.company === company &&
                (item.condition ?? "") === context &&
                matchesMeaning(field, item),
        );
    };
    // A user-saved "confirm every time" answer always wins. A planned
    // first-person response is bound to the entire question and job.
    if (review && scope === "job" && job && !exact) {
        const terms = [
            job.employer && "Employer " + job.employer,
            job.location && "Location " + job.location,
            field.group && "Group " + field.group,
            field.help && "Instructions " + field.help,
            field.control ?? field.kind,
            ...field.options.map((option) => option.text),
        ];
        const bound = terms
            .filter((part): part is string => !!part)
            .map((part) => part.trim().replaceAll("\\", "\\\\").replaceAll("·", "\\·"))
            .join(" · ");
        if (bound.length <= 900) {
            const previous = find(false, bound) ?? equivalent(bound);
            if (previous || (field.retention && field.retention.scope !== "skip")) {
                return { company, condition: bound, previous, review: false };
            }
        } else if (field.retention && field.retention.scope !== "skip") {
            return;
        }
    }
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
    return { company, condition, previous: exact ?? semantic ?? (!review ? equivalent(condition) : undefined), review };
}

export function savedForField(
    field: Field,
    answers: ApplicationFact[],
    jobId?: string,
    mapping?: Mapping,
    job?: Context,
) {
    const contact = contactMapping(mapping);
    if (
        field.ambiguous ||
        field.appendable ||
        letterField(field) ||
        questionnaireField(field) ||
        (mapping === "manual" && privacy(field) !== "review") ||
        (dependent(field) && !boundFollowUp(field)) ||
        field.section ||
        privacy(field) === "manual" ||
        skillMenu(field) ||
        (contact && !jobPreference(contact))
    ) {
        return;
    }
    const specific = memoryTarget(field, answers, "job", jobId, job, mapping)?.previous;
    if (specific || dependent(field)) {
        return specific;
    }
    if (field.decision?.scope === "job" || mapping === "question" || jobBound(field) || privacy(field) === "review") {
        return;
    }
    const company = memoryTarget(field, answers, "company", jobId, job, mapping)?.previous;
    if (company) {
        return company;
    }
    if (contact || field.decision?.scope === "company" || contextOf(field) === "employer") {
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

// The interpretation sets scope and lifetime. Local constraints can
// narrow either one. An unclassified field never defaults to a global fact.
export function memoryAdvice(field: Field, mapping?: Mapping) {
    const contact = contactMapping(mapping);
    const plan = field.retention ?? field.decision?.retention;
    const duration = plan?.lifetime ?? field.decision?.lifetime ?? "90";
    const context = contextOf(field);
    let scope: Remember;
    if (
        privacy(field) ||
        jobBound(field) ||
        dependent(field) ||
        mapping === "question" ||
        contact === "source" ||
        contact === "referrer" ||
        plan?.scope === "job" ||
        field.decision?.scope === "job"
    ) {
        scope = "job";
    } else if (
        context === "employer" ||
        context === "location" ||
        contact === "workLocation" ||
        plan?.scope === "company" ||
        field.decision?.scope === "company"
    ) {
        scope = "company";
    } else if (contact) {
        scope = contact;
    } else if (
        plan?.scope === "shared" ||
        mapping === "fact" ||
        mapping === "preference" ||
        field.decision?.scope === "shared"
    ) {
        scope = "shared";
    } else {
        scope = "job";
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
    return { scope, reason, duration, skip: plan?.scope === "skip" };
}

// Panel edits and trusted site changes use the same decision. Never widen a
// scoped answer just because the job or its employer could not be identified.
export function automaticMemory(
    field: Field,
    policy: ReturnType<typeof fieldPolicy>,
    value: string | undefined,
    job?: MemoryJob,
    saved?: ApplicationFact,
) {
    if (
        (dependent(field) && !boundFollowUp(field)) ||
        (field.retention ?? field.decision?.retention)?.scope === "skip" ||
        policy.manual ||
        (policy.review && (saved?.review || (!saved && !field.retention))) ||
        field.unverified ||
        (typeof policy.mapping === "object" && policy.mapping.confirm)
    ) {
        return;
    }
    const advice = memoryAdvice(field, policy.mapping);
    const preferred = saved ? answerFact(saved).scope : advice.scope;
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
    // A scoped measurement is an answer to the question, never a profile
    // aggregate. Resolve the mapping once for read, edit and execution.
    if (mapping === "yearsExperience" && answerCondition(field) !== "") {
        mapping = "fact";
    }
    const protectedField = privacy(field);
    const review = protectedField === "review" && !field.section;
    const manual =
        !!field.ambiguous || (mapping === "manual" && !review) || (field.kind === "select" && mapping === "question");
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
                if (!jobBound(field)) {
                    memoryScopes.push("company");
                }
                memoryScopes.push("job");
            }
        } else {
            if (!jobBound(field) && !review) {
                memoryScopes.push("company");
                if (contextOf(field) !== "employer") {
                    memoryScopes.push("shared");
                }
            }
            memoryScopes.push("job");
        }
    }
    const limit = letter ? documentTarget(field).limit : Math.min(5000, field.limit ?? 5000);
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
        // A model can select only a source approved for this particular
        // question. Seeing a fact in a search result is never sufficient.
        permitsSource(
            grant: { purpose: string; detail: string; evidence: number[] },
            request: { source: "experience" | "narrative" | "detail"; detail: string; evidence: number[] },
            disclosed: ReadonlySet<number>,
        ) {
            if (manual || review || field.unverified || grant.purpose !== request.source) {
                return false;
            }
            if (request.source === "detail") {
                return !dependent(field) && grant.detail === request.detail && (!contact || contact === request.detail);
            }
            return (
                !contact &&
                request.evidence.length > 0 &&
                request.evidence.every((id) => disclosed.has(id) && grant.evidence.includes(id))
            );
        },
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
        canBatch(value: string, saved?: ApplicationFact, pending?: Remember, reuse = false) {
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
export function canSolve(field: Field, match?: Mapping, hasJob = false) {
    const policy = fieldPolicy(field, match);
    if (policy.review) {
        if (!hasJob || dependent(field) || (match && match !== "ask")) {
            return false;
        }
    } else if (privacy(field) || contextKind(field) || (match && match !== "question" && match !== "fact")) {
        return false;
    }
    return (
        !policy.manual &&
        !policy.skill &&
        (!policy.contact || (policy.allowMatch && !jobPreference(policy.contact))) &&
        !field.section &&
        !field.questionnaire &&
        !field.unverified &&
        !field.appendable &&
        !letterField(field) &&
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
