/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Evidence
 */

import { matchesTag, type TagName } from "@get-hired/career-tags";
import type { CareerFact, CareerProfile } from "./model.ts";

export function confirmed(fact: CareerFact) {
    return fact.status === "confirmed" && fact.confirmedAt !== null;
}

export function confirmedTags(profile: CareerProfile) {
    const ids = new Set(
        profile.facts
            .filter(confirmed)
            .flatMap((f) => f.tags.filter((t) => t.status === "accepted").map((t) => t.tagId)),
    );
    return profile.tags.filter((t) => ids.has(t.id)).sort((a, b) => a.name.localeCompare(b.name));
}

// A tag selects evidence. It cannot become a claim or expose source notes.
export function resumeEvidence(profile: CareerProfile, query?: TagName) {
    const id = query && profile.tags.find((t) => matchesTag(t, query))?.id;
    const matches = profile.facts.filter(
        (f) => confirmed(f) && (!query || f.tags.some((t) => t.tagId === id && t.status === "accepted")),
    );
    const experiences = profile.experiences.flatMap((experience) => {
        const facts = matches
            .filter((f) => f.experienceId === experience.id)
            .map(({ id: factId, statement }) => ({ id: factId, statement }));
        return facts.length ? [{ ...experience, facts }] : [];
    });
    return { revision: profile.revision, experiences };
}
