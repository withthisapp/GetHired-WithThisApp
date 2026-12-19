/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Suggestions
 */

import type { ApplicationKey as Contact, Details } from "@get-hired/career-profile";
import { memoryIssue, type SavedAnswer } from "@get-hired/career-profile/answers";
import { countryName, countryRecord, sponsorship } from "./preferences/countries.ts";
import { preference } from "./preferences.ts";
import { localMapping, suggestedValue, type Field, type Mapping } from "./fields.ts";
import { fieldPolicy, savedForField, savedValue } from "./memory.ts";
import type { Application, HistoryEntry, Materials } from "./materials.ts";

export function historyValue(field: Field, entry: HistoryEntry) {
    if (field.section !== entry.kind || localMapping(field) === "manual") {
        return "";
    }
    const column = field.decision?.column;
    const name =
        column ??
        field.label
            .toLowerCase()
            .replace(/[＊*#:]/g, "")
            .replace(/\s+\d+$/, "")
            .replace(/\s+/g, " ")
            .trim();
    let value: string | null | undefined;
    if (
        column === "title" ||
        column === "role" ||
        column === "organization" ||
        column === "location" ||
        column === "url" ||
        column === "score" ||
        column === "area"
    ) {
        value = entry[column];
    } else if (entry.kind === "work" && /^(i )?(currently work here|current position)$/.test(name)) {
        value = entry.end === "present" ? "Yes" : "No";
    } else if (/^(company( name)?|employer( name)?|organization( name)?|公司名称)$/.test(name)) {
        value = entry.organization;
    } else if (entry.kind === "education" && /^(school( or university)?|university|institution)( name)?$/.test(name)) {
        value = entry.organization;
    } else if (entry.kind === "education" && /^(degree|qualification)$/.test(name)) {
        value = entry.title;
    } else if (entry.kind === "education" && /^(major|field of study|area of study)$/.test(name)) {
        value = entry.area;
    } else if (entry.kind === "education" && /^(gpa|grade)$/.test(name)) {
        value = entry.score;
    } else if (entry.kind === "project" && /^(project )?(name|title)$/.test(name)) {
        value = entry.title;
    } else if (entry.kind === "project" && /^(project )?(url|link|website)$/.test(name)) {
        value = entry.url;
    } else if (/^(job title|position( title)?|title|role|职位)$/.test(name)) {
        value = entry.kind === "project" ? entry.role : entry.title;
    } else if (/^(location|city, state)$/.test(name)) {
        value = entry.location;
    } else if (/^((job|role|project|work) )?(description|responsibilities|summary|duties|工作描述)$/.test(name)) {
        const lines = entry.description.split("\n");
        const limit = Math.min(5000, field.limit ?? 5000);
        value = "";
        for (const line of lines) {
            const next: string = value ? value + (field.kind === "textarea" ? "\n" : " ") + line : line;
            if (next.length <= limit) {
                value = next;
            }
        }
    } else if (/^(from|to|start|end|graduation)( date| month| year)?$/.test(name)) {
        const month = /^(from|start)/.test(name) ? entry.start : entry.end;
        if (!month || month === "present") {
            return "";
        }
        const getDatePart = () => {
            if (name.endsWith("year")) {
                return month.slice(0, 4);
            }
            if (name.endsWith("month")) {
                return month.slice(5);
            }
            return month;
        };
        value = getDatePart();
        if (value === month && /mm\s*\/\s*yyyy/i.test(field.hint ?? "")) {
            value = month.slice(5) + "/" + month.slice(0, 4);
        }
        if (name.endsWith("month") && field.kind === "select") {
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
    answers: SavedAnswer[],
    job?: Materials,
    details?: Details | null,
    history?: HistoryEntry[],
) {
    const policy = fieldPolicy(field, match);
    const { mapping, contact } = policy;
    const group = field.section + "-" + field.row;
    const entries = (job?.history ?? history)?.filter((e) => e.kind === field.section) ?? [];
    const index = rows[group] ?? field.row ?? 0;
    const entry = entries[index];
    const saved = savedForField(field, answers, job?.id, mapping, job);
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
    const issue = saved && memoryIssue(saved);
    const staleDate =
        contact === "startDate" &&
        /^\d{4}-\d\d-\d\d$/.test(raw) &&
        new Date(raw + "T23:59:59.999").getTime() < Date.now();
    const rule = details && !saved ? profileSuggestion(field, details, job) : undefined;
    const getSuggestedText = () => {
        if (issue || policy.manual || (mapping === "ask" && !saved)) {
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
    return { field, policy, rule, value, group, index, entries, saved, raw, issue, staleDate };
}
