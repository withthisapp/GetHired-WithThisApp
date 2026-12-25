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
    fieldKey,
    savedForField,
    answerFact,
    authorize,
    semanticCandidate,
    type Field,
    type Posting,
    type MemoryOrigin,
} from "@get-hired/career-application";
import { memoryIssue, memoryVersion, questionKey, type ApplicationFact } from "@get-hired/career-profile/answers";
import { redact } from "../index.ts";

export interface AnswerMemory {
    job: Pick<Posting, "id" | "employer" | "location"> | undefined;
    read(): ApplicationFact[];
    plan(field: Field, retention: NonNullable<Field["retention"]>): void;
    reused?(field: Field, origin: MemoryOrigin): void;
}

// Index question labels once. Never tokenize values, personal notes or
// qualifying instructions. Common words have little retrieval value.
const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
function terms(text: string) {
    return new Set(
        Array.from(segmenter.segment(questionKey(text)))
            .filter((s) => s.isWordLike)
            .map((s) => s.segment)
            .filter((s) => s.length > 1 || /\p{Script=Han}/u.test(s)),
    );
}

// A page should include the best candidate for each field before presenting
// alternatives for any of them. Scope checks are independent of ranking.
export function questionIndex<T extends Pick<ApplicationFact, "id" | "question" | "meaning">>(items: T[]) {
    const index = new Map<string, T[]>();
    for (const item of items) {
        for (const word of terms(
            item.meaning.purpose === "literal"
                ? item.question
                : [item.question, item.meaning.subject, ...item.meaning.queries].join(" "),
        )) {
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

export function applicationMemory(
    fields: Field[],
    memory?: AnswerMemory,
    approved: ReadonlyMap<string, string> = new Map(),
) {
    const initial = memory?.read() ?? [];
    const job = memory?.job;
    const shared = initial.filter(semanticCandidate);
    const rank = questionIndex(shared);
    const indexes = new Map(initial.map((a, i) => [a.id, i]));
    const grants = new Map<string, { field: Field; origin: MemoryOrigin }>();
    function directMatch(f: Field, rows: ApplicationFact[]) {
        return savedForField(f, rows, job?.id, fieldPolicy(f).mapping, job);
    }
    // Conditional metadata may be inspected before answering the parent.
    // Only a subsequent live affirmative selection can release the value.
    function target(f: Field) {
        return f.prerequisite ? { ...f, prerequisite: { ...f.prerequisite, affirmative: true } } : f;
    }
    function candidates(f: Field, query: string, browse = false) {
        const direct = directMatch(target(f), initial);
        if (direct) {
            return browse || memoryIssue(direct) || direct.review ? [] : [direct];
        }
        const version = approved.get(f.id);
        const alias = version && initial.find((item) => memoryVersion(item) === version);
        if (
            alias &&
            !dependent(f) &&
            savedForField(f, initial, job?.id, { answerId: alias.id, version, equivalent: true }, job) === alias
        ) {
            return [alias];
        }
        const policy = fieldPolicy(f);
        if (
            dependent(f) ||
            policy.contact ||
            policy.review ||
            policy.manual ||
            f.decision?.scope === "job" ||
            f.decision?.scope === "company"
        ) {
            return [];
        }
        // An explicit tool query searches the full eligible corpus. Ranking
        // by the current wording is only a default, never a visibility gate.
        const pool =
            browse || query ? shared : rank([f.label, f.meaning?.subject, ...(f.meaning?.queries ?? [])].join(" "));
        return pool.filter((a) => questionKey(a.question) !== questionKey(f.label) && comparisonKind(f, a.question));
    }
    const defaults = fields.map((f) => candidates(f, ""));

    // Matching instructions constrain an answer but do not imply that
    // another field must be filled first. Both tools expose the same facts.
    function describe(field: Field, item: ApplicationFact) {
        const exact = questionKey(field.label) === questionKey(item.question);
        const fact = answerFact(item);
        return {
            source: fact.source,
            subject: redact(fact.meaning.subject),
            qualifiers: fact.meaning.qualifiers,
            verifiedEquivalent: (!exact && approved.get(field.id) === fact.version) || undefined,
            question: redact(fact.question),
            exact,
            scope: fact.scope,
            conditional: !!field.prerequisite,
            instructionsMatch: exact && !!field.help ? true : undefined,
            exactOption:
                exact && field.kind === "select"
                    ? field.options.filter((option) => option.text === item.answer).length === 1
                    : undefined,
        };
    }

    function search({ fields: indices, term, offset }: { fields: number[]; term: string; offset: number }) {
        const query = questionKey(term);
        const live = memory?.read() ?? [];
        const versions = new Set(live.filter((a) => !a.review && !memoryIssue(a)).map(memoryVersion));
        const rows = (query ? fields.map((f) => candidates(f, query)) : defaults)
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
                            [item.question, item.meaning.subject, ...item.meaning.queries].some((label) =>
                                questionKey(label).includes(query),
                            )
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
            const equivalent = !exact && approved.get(field.id) === memoryVersion(item);
            const convert = !equivalent && !exact && comparisonKind(field, item.question) === "convertible";
            grants.set(handle, {
                field,
                origin: {
                    answerId: item.id,
                    version: memoryVersion(item),
                    ...(equivalent && { equivalent: true as const }),
                    ...(convert && { convert: true as const }),
                },
            });
            return { field: i, handle, ...describe(field, item) };
        });
        // Browse redacted labels only when ranking missed. A label cannot
        // be used as a handle. Sol must search for it explicitly first.
        const unmatched = fields.filter(
            (f, i) =>
                !query &&
                !defaults[i]?.length &&
                (!indices.length || indices.includes(i)) &&
                !directMatch(target(f), live),
        );
        const labels = new Set<string>();
        for (const field of unmatched) {
            for (const item of candidates(field, "", true)) {
                if (versions.has(memoryVersion(item))) {
                    labels.add(redact(item.question));
                }
            }
        }
        const pageStart = Math.max(0, start - rows.length);
        const otherQuestions = [...labels].slice(pageStart, pageStart + 20 - results.length);
        return {
            results,
            otherQuestions,
            remaining: Math.max(0, rows.length + labels.size - start - results.length - otherQuestions.length),
        };
    }
    function lookup(f: Field, handle: string, rows: ApplicationFact[]) {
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
        if (!f || !hit) {
            return { available: false };
        }
        const { item, origin } = hit;
        return {
            available: true,
            ...describe(f, item),
            updated: item.updated,
            lifetime: item.lifetime,
            conversion: !!origin.convert,
        };
    }
    function resolve(f: Field, handle: string) {
        if (f.prerequisite && !f.prerequisite.affirmative) {
            return;
        }
        const grant = grants.get(handle);
        if (!grant || grant.field.id !== f.id || fieldKey(grant.field) !== fieldKey(f)) {
            return;
        }
        return authorize({
            action: "memory",
            field: f,
            rows: memory?.read() ?? [],
            job,
            mapping: grant.origin,
            version: grant.origin.version,
            via: "sol",
        });
    }
    return {
        search,
        inspect,
        resolve,
        available: defaults.some((items) => items.length > 0) || shared.length > 0,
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
