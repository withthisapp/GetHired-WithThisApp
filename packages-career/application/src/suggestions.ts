/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Suggestions
 */

import type { ApplicationKey as Contact, Details } from "@get-hired/career-profile";
import { memoryIssue, type ApplicationFact } from "@get-hired/career-profile/answers";
import { countryName, countryRecord, sponsorship } from "./preferences/countries.ts";
import { preference } from "./preferences.ts";
import {
    contextKind,
    historyColumn,
    localMapping,
    placeKey,
    suggestedValue,
    type Field,
    type Mapping,
} from "./fields.ts";
import { canSolve, fieldPolicy, savedForField, savedValue, type MemoryJob } from "./memory.ts";
import type { Application, HistoryEntry, Materials } from "./materials.ts";

export function historyValue(field: Field, entry: HistoryEntry) {
    if (field.section !== entry.kind || localMapping(field) === "manual") {
        return "";
    }
    const column = field.decision?.column ?? historyColumn(field);
    if (!column) {
        return "";
    }
    let value: string | null | undefined;
    if (column === "current position") {
        if (entry.kind !== "work") {
            return "";
        }
        value = entry.end === "present" ? "Yes" : "No";
    } else if (column === "description") {
        const lines = entry.description.split("\n");
        const limit = Math.min(5000, field.limit ?? 5000);
        value = "";
        for (const line of lines) {
            const next: string = value ? value + (field.kind === "textarea" ? "\n" : " ") + line : line;
            if (next.length <= limit) {
                value = next;
            }
        }
    } else if (
        column === "organization" ||
        column === "title" ||
        column === "area" ||
        column === "score" ||
        column === "role" ||
        column === "url" ||
        column === "location"
    ) {
        value = entry[column];
    } else {
        const month = column.startsWith("start") ? entry.start : entry.end;
        if (!month || month === "present") {
            return "";
        }
        // Experience records have month precision. Never invent a first day.
        if (field.kind === "month") {
            return suggestedValue(field, month);
        }
        if (field.kind === "date" || field.control === "date" || /\bdd[./-]|[./-]dd\b/i.test(field.hint ?? "")) {
            return "";
        }
        const getDatePart = () => {
            if (column.endsWith("year")) {
                return month.slice(0, 4);
            }
            if (column.endsWith("month")) {
                return month.slice(5);
            }
            return month;
        };
        value = getDatePart();
        if (value === month && /mm\s*\/\s*yyyy/i.test(field.hint ?? "")) {
            value = month.slice(5) + "/" + month.slice(0, 4);
        }
        if (column.endsWith("month") && field.kind === "select") {
            const date = new Date(month + "-01T00:00Z");
            for (const format of ["long", "short"] as const) {
                const option = suggestedValue(field, date.toLocaleString("en-US", { month: format, timeZone: "UTC" }));
                if (option) {
                    return option;
                }
            }
            return suggestedValue(field, value) || suggestedValue(field, String(Number(value)));
        }
    }
    return value && value.length <= Math.min(field.limit ?? 5000, 5000) ? suggestedValue(field, value) : "";
}

function professional(key: Contact, history: HistoryEntry[]) {
    const roles = history.filter((e) => e.kind === "work");
    const current = roles.filter((e) => e.end === "present");
    if (key === "currentCompany" || key === "currentJobTitle") {
        return current.length === 1 && current[0]
            ? ((key === "currentCompany" ? current[0].organization : current[0].title) ?? "")
            : "";
    }
    if (key !== "yearsExperience" || !roles.length || roles.some((e) => !e.start || !e.end)) {
        return "";
    }
    const month = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
    const now = month(new Date().toISOString().slice(0, 7));
    const periods = roles
        .map((e) => [month(e.start), e.end === "present" ? now : Math.min(now, month(e.end))] as const)
        .sort(([a], [b]) => a - b);
    let months = 0,
        last = 0;
    for (const [start, end] of periods) {
        months += Math.max(0, end - Math.max(last, start));
        last = Math.max(last, end);
    }
    return months ? String(Math.floor(months / 12)) : "";
}

function reminder(field: Field, details?: Details | null, employer = "") {
    const text = field.label.toLowerCase().replace(/\bu\.?s\.?a?\b\.?|united states of america/g, "united states");
    if (/without|not |no |except|unless|compensation|salary|citizen/i.test(text)) {
        return "";
    }
    const rows = details?.eligibility?.filter((row) => {
        const country = countryName(row.country).toLowerCase();
        return country.length > 2 && (" " + text.replace(/[^\p{L} ]/gu, " ") + " ").includes(" " + country + " ");
    });
    if (rows?.length !== 1 || !rows[0] || !details) {
        return "";
    }
    const match = countryRecord(details, rows[0].country, employer);
    if (match.issue || match.row !== rows[0]) {
        return "";
    }
    if (/sponsor/.test(text) && !/authori[sz]|eligible/.test(text)) {
        const now = /now|currently|today/.test(text);
        const later = /future|later/.test(text);
        if (now !== later) {
            return (now ? rows[0].sponsorshipNow : rows[0].sponsorshipLater) ?? "";
        }
        return sponsorship(rows[0]).value;
    }
    return /authori[sz]ed to work|right to work/.test(text) && !/sponsor|visa/.test(text) ? rows[0].authorized : "";
}

export function profileSuggestion(field: Field, details: Details, job?: Application) {
    if (field.appendable) {
        return;
    }
    const rule = preference(field, details, job);
    if (!rule) {
        return;
    }
    if (
        field.decision?.context?.kind === "questionnaire" &&
        field.kind === "select" &&
        field.decision.choices?.filter((choice) => choice === rule.value).length !== 1
    ) {
        return;
    }
    const value =
        field.kind === "select" && field.options.length
            ? suggestedValue(
                  { ...field, options: field.options.map((o) => ({ text: o.text, value: o.text })) },
                  rule.value,
              )
            : suggestedValue(field, rule.value);
    if (value.length > (field.limit ?? 5000) || (field.kind === "number" && !/^\d+(\.\d+)?$/.test(value))) {
        return;
    }
    return { ...rule, value };
}

export function suggestField(
    field: Field,
    match: Mapping | undefined,
    edit: string | undefined,
    rows: Record<string, number>,
    answers: ApplicationFact[],
    job?: Materials,
    details?: Details | null,
    history?: HistoryEntry[],
    memoryJob: MemoryJob | undefined = job,
) {
    const policy = fieldPolicy(field, match);
    const { mapping, contact } = policy;
    const group = field.section + "-" + field.row;
    const entries = (job?.history ?? history)?.filter((e) => e.kind === field.section) ?? [];
    const index = rows[group] ?? field.row ?? 0;
    const entry = entries[index];
    const saved = savedForField(field, answers, memoryJob?.id, mapping, memoryJob);
    const skillList = job && /^(technical )?skills\s*\*?$/i.test(field.label) && field.kind !== "select";
    // Only split a two-part name when the stored given name independently
    // confirms the order. Never derive legal identity from a display name.
    const parts = details?.fullName?.trim().split(/\s+/);
    const named =
        parts?.length === 2 &&
        parts[0] === details?.preferredName &&
        !details?.firstName &&
        !details?.lastName &&
        /^(first|last) name$/i.test(field.label);
    const domesticPhone =
        field.phoneCountry &&
        countryName(details?.country ?? "") === "United States" &&
        /^(?:1)?[2-9]\d{2}[2-9]\d{6}$/.test(details?.phone?.replace(/[\s()+.-]/g, "") ?? "");
    const defaults: Details = {
        firstName: named ? parts[0] : "",
        lastName: named ? parts[1] : "",
        phoneCountry: domesticPhone ? "United States +1" : "",
        fullName: details?.firstName && details.lastName ? details.firstName + " " + details.lastName : "",
        fullLocation: details?.city ? [details.city, details.region, details.country].filter(Boolean).join(", ") : "",
        portfolio: details?.website,
        otherWebsite: details?.portfolio || !field.hasPortfolio ? details?.website : undefined,
    };
    const fromHistory =
        field.decision?.source === "verified_experience" || field.decision?.source === "deterministic_calculation";
    let raw;
    if (contact === "source" && (field.source || job?.channel)) {
        raw = (field.source || job?.channel)!;
    } else if (contact) {
        raw =
            details?.[contact] ||
            defaults[contact] ||
            (fromHistory || !field.decision?.source ? professional(contact, history ?? job?.history ?? []) : "");
    } else if (policy.review) {
        raw = reminder(field, details, job?.employer);
    } else if (/^notice period\??$/i.test(field.label)) {
        raw = details?.noticePeriod ?? "";
    } else {
        raw = "";
    }
    // Some location menus require a country suffix. Only enrich a two-part
    // location when the independently saved city and region agree.
    if (
        contact === "fullLocation" &&
        field.kind === "select" &&
        details?.city &&
        details.region &&
        countryName(details.country ?? "") === "United States" &&
        raw.split(",").length === 2 &&
        placeKey(raw) === placeKey(details.city + ", " + details.region)
    ) {
        raw += ", United States";
    }
    const issue = saved && memoryIssue(saved);
    const staleDate =
        contact === "startDate" &&
        /^\d{4}-\d\d-\d\d$/.test(raw) &&
        new Date(raw + "T23:59:59.999").getTime() < Date.now();
    const checkProfile = !saved || (policy.review && !saved.review);
    const rule = details && checkProfile ? profileSuggestion(field, details, job) : undefined;
    const needsContext = checkProfile && !!job && !!contextKind(field) && field.decision?.context?.job !== job.id;
    const getSuggestedText = () => {
        if (field.appendable || issue || policy.manual || (mapping === "ask" && !saved)) {
            return "";
        }
        if (saved) {
            return savedValue(field, saved, mapping);
        }
        if (staleDate) {
            return "";
        }
        if (entry) {
            return historyValue(field, entry);
        }
        if (raw) {
            return suggestedValue(field, raw);
        }
        if (skillList) {
            return job.skills.join(", ");
        }
        return "";
    };
    const value = edit ?? (rule?.value || getSuggestedText());
    return {
        field,
        match,
        policy,
        rule,
        value,
        group,
        index,
        entries,
        saved,
        raw,
        issue,
        staleDate,
        needsContext,
        memoryJob,
    };
}

// Assign one owner per question. Previewed mappings and profile rules use
// local validation even when the same control could otherwise go to Sol.
export function answerAction(
    { field, match, policy, saved, rule, needsContext, memoryJob }: ReturnType<typeof suggestField>,
    { local, answer }: { local?: boolean; answer: boolean },
    reuse?: boolean,
) {
    if (saved && (!reuse || saved.review || (rule && !rule.promptOnly))) {
        return "review";
    }
    if (local) {
        return "batch";
    }
    if (needsContext) {
        return "match";
    }
    if ((rule && !rule.promptOnly) || typeof match === "object") {
        return "batch";
    }
    if (answer && canSolve(field, match, !!memoryJob)) {
        return "solve";
    }
    return !saved && policy.allowMatch ? "match" : "batch";
}
