/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Preferences
 * @description Learning
 */

import { detailsSchema, type Details } from "@get-hired/career-profile";
import type { Application } from "../materials.ts";
import { contextKind, privacy, type Field } from "../fields.ts";
import { companyKey } from "../memory.ts";

import { profileSuggestion } from "../suggestions.ts";
import { expired, key } from "./countries.ts";
import { questionnaireRule } from "./questionnaire.ts";
import {
    arrangementRows,
    employerRows,
    employmentColumn,
    namesEmployer,
    payRows,
    payTerms,
    requirement,
    supported,
} from "./terms.ts";

// The renderer previews a scope. The main process derives it again from the
// live field before writing, and again before committing the verified answer.
export type RuleInput = { scope: string; until?: string | undefined; limit?: number | undefined };

export function rulePrompt(field: Field, job: Application, details: Details) {
    const context = field.decision?.context;
    if (
        !context ||
        (!context.approved && context.kind !== "questionnaire") ||
        context.job !== job.id ||
        context.kind !== contextKind(field) ||
        !supported(field) ||
        privacy(field) === "manual" ||
        field.decision?.scope === "dependent"
    ) {
        return;
    }
    if (context.kind === "questionnaire") {
        const prompt = questionnaireRule(field, job, details);
        return prompt && !prompt.row ? prompt : undefined;
    }
    if (context.kind === "pay") {
        const terms = payTerms(field, job, context.country);
        if (!terms || payRows(details, terms).length || !["text", "number"].includes(field.kind)) {
            return;
        }
        const scope = [terms.kind, terms.country, terms.currency, terms.period, terms.role].filter(Boolean).join(" · ");
        return { kind: "pay" as const, scope, terms };
    }
    if (context.kind === "employment") {
        if (!companyKey(job)) {
            return;
        }
        const rows = employerRows(details, job.employer);
        const row = rows[0];
        const column = employmentColumn(field.label);
        if (
            rows.length > 1 ||
            (row && (expired(row) || row[column])) ||
            (column === "agency" && row?.current !== "Yes")
        ) {
            return;
        }
        const employer = job.employer.trim();
        const names = row ? [row.company, ...row.aliases.split(",")] : [employer];
        let company = row?.company ?? employer;
        if (!names.some((name) => namesEmployer(field.label, name))) {
            // Offer a named group only when the applicant can see and confirm
            // both the posting employer and its matching group in the question.
            const group = field.label.match(/\b([A-Z][A-Za-z0-9&.-]+) (?:network|[Aa]gency)\b/)?.[1];
            if (
                row ||
                !group ||
                !key(employer).startsWith(key(group) + " ") ||
                employer.includes(",") ||
                employerRows(details, group).length
            ) {
                return;
            }
            company = group;
        }
        const aliases = row?.aliases ?? (company === employer ? "" : employer);
        const label = {
            current: "Currently employed",
            previous: "Previously employed",
            contractorIncluded: "Ever employed or contracted",
            agency: "Current agency",
        }[column];
        const scope = [label, company, aliases].filter(Boolean).join(" · ");
        return { kind: "employment", scope, column, row, company, aliases } as const;
    }
    if (context.kind === "office" || context.kind === "travel") {
        const location = job.location?.trim();
        const amount = requirement(context.kind, field.label, job);
        if (!location || amount === undefined || location.length > 100) {
            return;
        }
        const column = context.kind === "office" ? "days" : "travel";
        const rows = arrangementRows(details, location);
        const row = rows[0];
        if (rows.length > 1 || (row && (expired(row) || row[column] !== undefined))) {
            return;
        }
        const unit = column === "days" ? "office days per week" : "% travel";
        const scope = location + " · " + amount + " " + unit;
        return { kind: "arrangement", scope, column, row, amount, location, unit } as const;
    }

    return undefined;
}

export type RulePrompt = NonNullable<ReturnType<typeof rulePrompt>>;

export function learnRule(
    field: Field,
    job: Application,
    details: Details,
    value: string,
    input: RuleInput,
): Details | undefined {
    const prompt = rulePrompt(field, job, details);
    if (!prompt || input.scope !== prompt.scope) {
        return;
    }
    let next: Details;
    if (prompt.kind === "questionnaire") {
        if (
            expired(input) ||
            (field.kind === "select" && field.decision?.choices?.filter((t) => t === value).length !== 1)
        ) {
            return;
        }
        next = {
            ...details,
            questionnaire: [
                ...(details.questionnaire ?? []),
                { fact: prompt.fact, scope: prompt.key, prompt: prompt.prompt, answer: value, until: input.until },
            ],
        };
    } else if (prompt.kind === "pay") {
        if (!input.until || expired(input)) {
            return;
        }
        next = {
            ...details,
            compensation: [...(details.compensation ?? []), { ...prompt.terms, amount: value, until: input.until }],
        };
    } else if (prompt.kind === "employment") {
        const { row, column, company, aliases } = prompt;
        const item = row ?? { company, aliases, agency: "", current: "", previous: "", contractorIncluded: "" };
        if (column !== "agency" && !/^(yes|no)$/i.test(value)) {
            return;
        }
        let answer;
        if (column === "agency") {
            answer = value.trim();
        } else if (value.toLowerCase() === "yes") {
            answer = "Yes";
        } else {
            answer = "No";
        }
        const employment = [...(details.employment ?? []).filter((r) => r !== row), { ...item, [column]: answer }];
        next = { ...details, employment };
    } else {
        const { row, column, location } = prompt;
        if (input.limit === undefined) {
            return;
        }
        const arrangements = [
            ...(details.arrangements ?? []).filter((r) => r !== row),
            { ...row, location, [column]: input.limit },
        ];
        next = { ...details, arrangements };
    }
    const result = detailsSchema.safeParse(next);
    if (result.success && value && profileSuggestion(field, result.data, job)?.value === value) {
        return result.data;
    }

    return undefined;
}
