/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Preferences
 * @description Questionnaire
 */

import { questionnaireFacts, type Details } from "@get-hired/career-profile";
import type { Field } from "../fields.ts";
import type { Application } from "../materials.ts";
import { privacy } from "../fields.ts";
import { companyKey } from "../memory.ts";
import { eligibilityCountry, key } from "./countries.ts";
import { supported } from "./terms.ts";

// Luna identifies the question. Resolve all boundaries locally from this
// posting and the public label, never from a previously selected answer.
export function questionnaireRule(field: Field, job: Application, details: Details) {
    const c = field.decision?.context;
    if (
        !field.questionnaire ||
        !c ||
        c.job !== job.id ||
        c.kind !== "questionnaire" ||
        !c.fact ||
        privacy(field) === "manual" ||
        !supported(field)
    ) {
        return;
    }
    const fact = c.fact;
    const employer = companyKey(job);
    const location = job.location && key(job.location);
    const tenant = employer && job.host && job.host.toLowerCase() + " · " + employer;
    let scope: string | undefined;
    if (fact === "degree") {
        scope = "All employers";
    } else if (fact === "language") {
        const languages = field.label.match(
            /\b(English|German|French|Spanish|Mandarin|Chinese|Japanese|Italian|Portuguese|Dutch|Korean|Arabic|Hindi)\b/gi,
        );
        if (languages?.length === 1) {
            scope = key(languages[0]);
        }
    } else if (fact === "residence") {
        scope = eligibilityCountry(field, "");
    } else if (fact === "affiliation" || fact === "partner") {
        scope = tenant;
    } else if (fact === "modules") {
        scope = job.report.title.slice(0, 120) + " · " + job.id;
    } else if (tenant && location) {
        scope = tenant + " · " + location;
    }
    if (!scope || scope.length > 500) {
        return;
    }
    const prompt = JSON.stringify([field.label, field.kind, field.group, field.help]);
    const row = details.questionnaire?.find((r) => r.fact === fact && r.scope === scope);
    // A tentative classification can be explicitly confirmed when saving.
    // Reuse for a different phrasing always requires a confident classification.
    if (!c.approved && (row ? row.prompt !== prompt : field.decision!.confidence < 0.7)) {
        return;
    }
    return {
        kind: "questionnaire" as const,
        fact,
        key: scope,
        row,
        prompt,
        scope: questionnaireFacts[fact] + " · " + scope,
    };
}
