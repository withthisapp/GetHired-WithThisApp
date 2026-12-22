/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Live Profile
 */

import type { CareerChange } from "@get-hired/career-profile";
import type { openCareerStore } from "@get-hired/career-storage";
export function seed(store: ReturnType<typeof openCareerStore>, ash: boolean) {
    if (store.revision() !== 0 || store.readDetails().email) {
        throw Error("Profile must be blank");
    }
    const city = ash ? "New York" : "Los Angeles",
        region = ash ? "NY" : "CA";
    const common = {
        firstName: "Alex",
        lastName: "Example",
        fullName: "Alex Example",
        phone: ash ? "2125550147" : "2135550148",
        email: "alex.example+" + (ash ? "ashby" : "lever") + "@example.com",
        city,
        region,
        country: "United States",
        fullLocation: ash ? "New York, NY" : "Los Angeles, CA",
        currentCompany: "Example Community Lab (Fictional Test)",
        currentJobTitle: "Community Programs Manager",
        yearsExperience: "7",
        headline: "Fictional test profile | Community Programs Manager",
        source: "Company website",
        commute: "Yes",
        website: "https://example.com/",
        portfolio: "https://example.com/portfolio",
        workMode: "Hybrid",
        letter: "attach",
    };
    store.saveDetails(common);
    store.savePreferences({
        ...store.preferences(),
        prepare: false,
        autoNext: false,
        applyOnOpen: true,
        answerContext:
            "These materials are for an unsubmitted fictional product test. For a cover letter, put TEST DOCUMENT - FICTIONAL PROFILE on its own line at the top. Keep the body concise and specific to the role. Do not invent facts or include a personal signature.",
    });
    const add = (change: CareerChange) => {
        const r = store.update({ revision: store.revision(), change });
        if (!r.ok) {
            throw Error("Invalid " + change.action);
        }
        return r.profile;
    };
    for (const [title, org, start, end, facts] of [
        [
            "Community Outreach Coordinator",
            "Sample Neighborhood Foundation",
            "2018-01",
            "2021-04",
            ["Recruited and trained 65 volunteers to help families access community services and public benefits."],
        ],
        [
            "Community Programs Manager",
            common.currentCompany,
            "2021-05",
            "present",
            [
                "Led a team of four coordinators and community partners to deliver financial coaching and workforce programs for 430 residents.",
                "Managed 12 fundraising and volunteer events each year, including vendor contracts, run-of-show schedules, registrations and post-event follow-up.",
                "Developed sponsorship proposals and managed relationships with 18 corporate partners to raise $310,000 for community services.",
            ],
        ],
    ] as const) {
        const current = add({
            action: "addExperience",
            fields: { kind: "work", title, organization: org, location: city + ", " + region, start, end },
        });
        for (const statement of facts) {
            const next = add({
                action: "addFact",
                experienceId: current.experiences[0]!.id,
                fields: { statement, tags: [], source: { type: "personal", reference: "Fictional test profile" } },
            });
            add({ action: "reviewFact", id: next.facts.at(-1)!.id, status: "confirmed" });
        }
    }
}
