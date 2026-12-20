/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Transport
 */

import { strict as assert } from "node:assert";
import type { Session } from "../smoke.ts";

// Keep the renderer and temporary profile on a synthetic key, even for a
// deliberately enabled metered run. Only this one endpoint can leave the app.
export async function transport({ app, storage }: Session, live: boolean) {
    assert.ok(storage, "The decision benchmark requires encrypted test storage.");
    await app.evaluate((_, enabled) => {
        const send = globalThis.fetch;
        const key = enabled && process.env.GET_HIRED_BENCHMARK_KEY;
        if (enabled && !key) {
            throw new Error("Missing GET_HIRED_BENCHMARK_KEY");
        }
        let calls = 0;
        Object.assign(globalThis, { benchmarkCalls: () => calls });
        globalThis.fetch = async (url, init) => {
            calls++;
            if (typeof init?.body !== "string") {
                throw new Error("Unexpected benchmark request");
            }
            const body = JSON.parse(init.body);
            const headers = new Headers(init.headers);
            if (
                url !== "https://api.openai.com/v1/decisions" ||
                init.method !== "POST" ||
                body.model !== "gpt-6-luna" ||
                headers.get("Authorization") !== "Bearer synthetic-key-for-isolated-smoke" ||
                calls > 20
            ) {
                throw new Error("Outside benchmark request budget");
            }
            if (key) {
                headers.set("Authorization", "Bearer " + key);
                return send(url, { ...init, headers, redirect: "error" });
            }
            // Simulate semantic decisions, never provide applicant values or token counts.
            const input = JSON.parse(body.input);
            const categories: Record<string, string> = {
                School: "organization",
                Degree: "title",
                "Start month": "start month",
                "Start year": "start year",
                "End month": "end month",
                "End year": "end year",
                "Local phone number": "phone",
                Name: "fullName",
                "Current Company": "currentCompany",
                "Which location are you applying for?": "workLocation",
                "Your name": "fullName",
                "Where are you located?": "fullLocation",
                "Current company": "currentCompany",
                Location: "fullLocation",
                "Location (City)": "city",
                "Current location": "fullLocation",
                "Preferred First Name": "preferredName",
                "Phone Number": "phone",
                "GitHub URL": "github",
            };
            const answers = [];
            for (const question of body.questions) {
                const { name, type } = question;
                if (type === "predicate") {
                    answers.push({ name, type, probability: 0.99 });
                    continue;
                }
                const offered = question.choices.map((item: { value: string }) => item.value);
                let choice;
                if (name === "action") {
                    choice = input.candidate;
                } else if (name === "recovery") {
                    choice = offered.includes("select_option") ? "select_option" : "request_review";
                } else if (Array.isArray(input)) {
                    const row = input.find((item) => item.field === name);
                    if (!row) {
                        continue;
                    }
                    choice = categories[row.label] ?? "ask";
                }
                if (offered.includes(choice)) {
                    answers.push({ name, type, choice, confidence: 0.99 });
                }
            }
            return Response.json({ answers });
        };
    }, live);
    return () => app.evaluate(() => (globalThis as typeof globalThis & { benchmarkCalls(): number }).benchmarkCalls());
}
