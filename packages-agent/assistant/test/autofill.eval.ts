/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Test
 * @description Autofill Eval
 */

import { fieldPolicy, localMapping, suggestField, type Field } from "@get-hired/career-application";
import type { ModelClient } from "@get-hired/agent-runtime";
import type { Details } from "@get-hired/career-profile";
import { matchFields } from "../src/service.ts";

// Frozen examples from nine forms, plus counterexamples. Values are synthetic.
// A null expectation means no automatic write, even if a suggestion is shown.
const notice = "What is your notice period (in days)?";
const cases: [string, string, string, string | null, string?][] = [
    ["Sphere Oracle", "How many OAF Project implementations have you worked on?", "0", "0"],
    [
        "Sphere Oracle",
        "How many years of experience as an Oracle Fusion Financial Technical Consultant do you have?",
        "0",
        "0",
    ],
    ["Sphere Agile", notice, "14", "14"],
    ["Mitsogo", "Years of Industry Experience", "6", "6"],
    ["Mitsogo", "Notice Period ( In Days )", "14", "14", notice],
    ["WPP", "What is your current notice period in days (if applicable)?", "14", "14", notice],
    ["Lever", "LinkedIn URL", "https://example.invalid/profile", "https://example.invalid/profile"],
    ["Render", "How did you hear about Render?", "Referral", null, "How did you hear about Example?"],
    ["CLEAR", "Are you authorized to work in the United States?", "Yes", null],
    ["Figma", "Preferred First Name", "Aves", "Aves"],
    ["IU", "Address Line 1", "123 Example Street", "123 Example Street"],
    ["Paraphrase", "How many days of notice do you need to give?", "14", "14", notice],
    ["Conversion", "Notice period in weeks", "14", "2", notice],
    ["Rounding", "Notice period in weeks", "15", null, notice],
    ["Calendar", "Notice period in business days", "14", null, notice],
    ["Technology", "Years of Java experience", "6", null, "Years of Python experience"],
    ["Polarity", "Do you lack a driving licence?", "Yes", null, "Do you hold a driving licence?"],
    ["Country", "Have you lived in Germany?", "Yes", null, "Have you lived in Canada?"],
    ["Time", "Do you currently hold a driving licence?", "Yes", null, "Have you ever held a driving licence?"],
    ["Conditional", "If yes, please specify", "Example", null],
];

export async function evaluateAutofill(client: ModelClient) {
    const rows = [];
    for (const [name, label, answer, expected, prior] of cases) {
        const field: Field = { id: "test", label, autocomplete: "", kind: "text", options: [] };
        const contact = localMapping(field);
        const details: Details = {};
        if (contact && contact !== "manual" && !prior) {
            details[contact] = answer;
        }
        const saved = contact ? [] : [{ id: "candidate", question: prior ?? label, answer, review: false }];
        const result = fieldPolicy(field).allowMatch
            ? await matchFields(
                  client,
                  [field],
                  saved.map(({ id, question }) => ({ id, question })),
              )
            : undefined;
        const decision = result?.decisions?.test;
        const resolved = suggestField(
            { ...field, decision },
            result?.matches.test,
            undefined,
            {},
            saved,
            undefined,
            details,
        );
        const actual = resolved.policy.canBatch(resolved.value, resolved.saved, undefined, true)
            ? resolved.value
            : null;
        rows.push({
            name,
            expected,
            actual,
            relation: decision?.relation,
            source: decision?.source,
            confidence: decision?.reuse ?? decision?.confidence,
        });
    }
    return {
        rows,
        incorrectWrites: rows.filter((r) => r.actual !== null && r.actual !== r.expected).length,
        unnecessaryQuestions: rows.filter((r) => r.actual === null && r.expected !== null).length,
    };
}
