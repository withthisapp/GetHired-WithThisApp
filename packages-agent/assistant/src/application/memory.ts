/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Application
 * @description Memory
 */

import {
    comparisonKind,
    dependent,
    fieldPolicy,
    savedForField,
    savedValue,
    semanticCandidate,
    type Field,
    type Posting,
    type MemoryOrigin,
} from "@get-hired/career-application";
import { memoryIssue, memoryVersion, questionKey, type SavedAnswer } from "@get-hired/career-profile/answers";
import { redact } from "../index.ts";

export interface AnswerMemory {
    job: Pick<Posting, "id" | "employer" | "location"> | undefined;
    read(): SavedAnswer[];
    plan(field: Field, retention: NonNullable<Field["retention"]>): void;
    reused?(field: Field, origin: MemoryOrigin): void;
}

// Index question labels once. Never tokenize values, personal notes or
// qualifying instructions. Common words have little retrieval value.
const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
function terms(text: string) {
    return new Set(
        Array.from(segmenter.segment(questionKey(text)))
            .filter(
                (s) =>
                    s.isWordLike &&
                    !/^(?:the|you|your|our|this|that|and|are|how|what|which|have|please|with|for|from|can|would|could|did|does|any|many)$/u.test(
                        s.segment,
                    ),
            )
            .map((s) => s.segment)
            .filter((s) => s.length > 2 || /\p{Script=Han}/u.test(s)),
    );
}

// A page should include the best candidate for each field before presenting
// alternatives for any of them. A term narrows the set, never grants access.
export function questionIndex<T extends Pick<SavedAnswer, "id" | "question">>(items: T[]) {
    const index = new Map<string, T[]>();
    for (const item of items) {
        for (const word of terms(item.question)) {
            const records = index.get(word) ?? [];
            records.push(item);
            index.set(word, records);
        }
    }
    return (label: string) => {
        const scores = new Map<T, number>();
        for (const word of terms(label)) {
            const matches = index.get(word);
            if (matches) {
                const weight = Math.log1p(items.length / matches.length);
                for (const item of matches) {
                    scores.set(item, (scores.get(item) ?? 0) + weight);
                }
            }
        }
        return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
    };
}

export function applicationMemory(fields: Field[], memory?: AnswerMemory) {
    const initial = memory?.read() ?? [];
    const job = memory?.job;
    const rank = questionIndex(initial.filter(semanticCandidate));
    const indexes = new Map(initial.map((a, i) => [a.id, i]));
    const grants = new Map<string, { field: Field; origin: MemoryOrigin }>();
    function directMatch(f: Field, rows: SavedAnswer[]) {
        return savedForField(f, rows, job?.id, fieldPolicy(f).mapping, job);
    }
    // Conditional metadata may be inspected before answering the parent.
    // Only a subsequent live affirmative selection can release the value.
    function target(f: Field) {
        return f.prerequisite ? { ...f, prerequisite: { ...f.prerequisite, affirmative: true } } : f;
    }
    const candidates = fields.map((f) => {
        const direct = directMatch(target(f), initial);
        if (direct) {
            return memoryIssue(direct) || direct.review ? [] : [direct];
        }
        if (dependent(f) || fieldPolicy(f).contact || f.decision?.scope === "job" || f.decision?.scope === "company") {
            return [];
        }
        return rank(f.label).filter(
            (a) => questionKey(a.question) !== questionKey(f.label) && comparisonKind(f, a.question),
        );
    });

    function search({ fields: indices, term, offset }: { fields: number[]; term: string; offset: number }) {
        const query = questionKey(term);
        const live = memory?.read() ?? [];
        const versions = new Set(live.filter((a) => !a.review && !memoryIssue(a)).map(memoryVersion));
        const rows = candidates
            .flatMap((items, i) => {
                if (!items.length || (indices.length && !indices.includes(i))) {
                    return [];
                }
                const field = fields[i]!;
                const current = directMatch(target(field), live);
                return items
                    .filter((item) => {
                        const same = questionKey(field.label) === questionKey(item.question);
                        return (
                            versions.has(memoryVersion(item)) &&
                            (current ? current.id === item.id : !same) &&
                            questionKey(item.question).includes(query)
                        );
                    })
                    .map((item, position) => ({
                        i,
                        field,
                        item,
                        position,
                        exact: questionKey(field.label) === questionKey(item.question),
                    }));
            })
            .sort((a, b) => Number(b.exact) - Number(a.exact) || a.position - b.position);
        const start = Math.max(0, offset);
        const results = rows.slice(start, start + 20).map(({ i, field, item, exact }) => {
            const handle = "m" + i + "-" + indexes.get(item.id);
            const convert = !exact && comparisonKind(field, item.question) === "convertible";
            grants.set(handle, {
                field,
                origin: { answerId: item.id, version: memoryVersion(item), ...(convert && { convert: true as const }) },
            });
            const scope = item.company ? "company" : "shared";
            return {
                field: i,
                handle,
                question: redact(item.question),
                exact,
                conditional: !!field.prerequisite,
                scope: item.jobId ? "job" : scope,
            };
        });
        return { results, remaining: Math.max(0, rows.length - start - results.length) };
    }
    function lookup(f: Field, handle: string, rows: SavedAnswer[]) {
        const grant = grants.get(handle);
        if (!grant || grant.field.id !== f.id) {
            return;
        }
        const { origin } = grant;
        const item = savedForField(f, rows, job?.id, origin, job);
        if (!item || item.review || memoryIssue(item) || memoryVersion(item) !== origin.version) {
            return;
        }
        return { item, origin };
    }
    function inspect(handle: string) {
        const f = grants.get(handle)?.field;
        const hit = f && lookup(target(f), handle, memory?.read() ?? []);
        if (!hit) {
            return { available: false };
        }
        const { item, origin } = hit;
        return {
            available: true,
            source: "user",
            question: redact(item.question),
            updated: item.updated,
            lifetime: item.lifetime,
            conditional: !!item.condition,
            conversion: !!origin.convert,
        };
    }
    function resolve(f: Field, handle: string) {
        if (f.prerequisite && !f.prerequisite.affirmative) {
            return;
        }
        const hit = lookup(f, handle, memory?.read() ?? []);
        if (!hit) {
            return;
        }
        const { item, origin } = hit;
        const value = savedValue(f, item, origin);
        return fieldPolicy(f, origin).canBatch(value, item, undefined, true) ? value : undefined;
    }
    return {
        search,
        inspect,
        resolve,
        available: candidates.some((items) => items.length > 0),
        saved: (f: Field) => !!directMatch(f, initial),
        reserved: (f: Field) => !!directMatch(f, initial) || !!directMatch(f, memory?.read() ?? []),
        confirmed(f: Field, handle: string) {
            const grant = grants.get(handle);
            if (grant?.field.id === f.id) {
                memory?.reused?.(f, grant.origin);
            }
        },
    };
}
