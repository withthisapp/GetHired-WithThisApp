/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Proposal
 */

import {
    chatEntry,
    entryLabels,
    type CareerChange,
    type CareerProfile,
    type Experience,
} from "@get-hired/career-profile";
function describe(fields: Omit<Experience, "id">) {
    const { kind, title, organization, start, end, summary } = chatEntry(fields);
    return [
        entryLabels[kind],
        title,
        organization ?? "Independent",
        (start || "Unknown start") + " – " + (end || "Unknown end"),
        summary,
    ]
        .filter(Boolean)
        .join(" · ");
}

export function preview(profile: CareerProfile, change: CareerChange) {
    if (change.action === "addExperience" || change.action === "editExperience") {
        const current =
            change.action === "editExperience" ? profile.experiences.find((e) => e.id === change.id) : undefined;
        const count = profile.facts.filter((f) => f.experienceId === current?.id && f.status === "confirmed").length;
        return {
            title: current ? "Edit experience" : "Add experience",
            before: current && describe(current),
            after: describe(change.fields),
            note: count ? "Confirmed bullets that will need review again: " + count : undefined,
        };
    }
    if (change.action === "addFact" || change.action === "editFact") {
        const current = change.action === "editFact" ? profile.facts.find((f) => f.id === change.id) : undefined;
        const owner = profile.experiences.find(
            (e) => e.id === (change.action === "addFact" ? change.experienceId : current?.experienceId),
        )!;
        const target = describe({ ...owner, summary: "" });
        return {
            title: (current ? "Edit bullet · " : "Add bullet · ") + target,
            before: current?.statement,
            after: change.fields.statement,
            note: "Review this bullet separately before using it in a resume.",
        };
    }
    throw new Error("Unexpected proposal");
}
