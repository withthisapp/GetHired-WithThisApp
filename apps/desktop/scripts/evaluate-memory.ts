/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Evaluate Memory
 */

import { app, BrowserWindow, safeStorage, session } from "electron";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { solveForm } from "@get-hired/agent-assistant/service";
import { createSettingsStore } from "@get-hired/agent-settings/store";
import { modelUsage } from "@get-hired/agent-settings/usage";
import { memoryTarget, type Field } from "@get-hired/career-application";
import type { ApplicationFact } from "@get-hired/career-profile/answers";
import { inspectPage } from "../src/main/page.ts";

app.enableSandbox();
const development = process.env.LIVE_KEY === "development";
app.setName(development ? "Get Hired Development" : "Get Hired evaluation");
app.on("window-all-closed", () => {});
const fixtures = [
    {
        form: 'data-qa="application-form"',
        url: "https://jobs.lever.co/example/test/apply",
        label: "Which programming language do you prefer?",
        unknown: "How many direct reports do you have?",
        repeat: "Can you work hybrid in New York City, attending the office three days per week?",
        changed: "Can you work hybrid in New York City, attending the office five days per week?",
    },
    {
        form: 'id="application_form"',
        url: "https://job-boards.greenhouse.io/example/jobs/123",
        label: "你最喜欢使用哪种编程语言？",
        unknown: "你目前管理多少名直属员工？",
        repeat: "你能接受混合办公，每周三天到纽约市办公室工作吗？",
        changed: "你能接受混合办公，每周三天到旧金山办公室工作吗？",
    },
    {
        form: 'aria-label="Job application"',
        url: "https://careers.example.org/apply",
        label: "¿Cuál es tu lenguaje de programación preferido?",
        unknown: "¿Cuántos empleados supervisas actualmente?",
        repeat: "¿Puedes trabajar en modalidad híbrida y acudir a la oficina de Nueva York tres días a la semana?",
        changed: "¿Puedes trabajar en modalidad híbrida y acudir a la oficina de Nueva York cuatro días a la semana?",
    },
];

async function evaluate() {
    const key = development
        ? await createSettingsStore(join(app.getPath("appData"), "Get Hired Development"), safeStorage).getKey()
        : readFileSync(0, "utf8").trim();
    if (!key) {
        throw new Error("Missing test key.");
    }
    const isolated = session.fromPartition("memory-evaluation", { cache: false });
    // These are local fixtures. No live board receives a request.
    isolated.protocol.handle("https", (request) => {
        const fixture = fixtures.find((f) => f.url === request.url);
        if (!fixture || request.method !== "GET") {
            return new Response(null, { status: 403 });
        }
        const inputs = [fixture.label, fixture.unknown, fixture.repeat, fixture.changed]
            .map((label, i) => '<label for="q' + i + '">' + label + '</label><input required id="q' + i + '">')
            .join("");
        const html = "<main><h1>Apply for this job</h1><form " + fixture.form + ">" + inputs + "</form></main>";
        return new Response("<!doctype html><meta charset='utf-8'>" + html, {
            headers: {
                "content-type": "text/html; charset=utf-8",
                "content-security-policy": "default-src 'none'; form-action 'none'",
            },
        });
    });
    const fact: ApplicationFact = {
        id: "fact",
        source: "site",
        question: "Favorite programming language",
        answer: "Python",
        review: false,
        updated: Date.now(),
        lifetime: "365",
        meaning: {
            purpose: "fact",
            subject: "Preferred programming language",
            context: "general",
            queries: ["coding language"],
            qualifiers: [],
            expiresOnAnswerDate: false,
        },
    };
    const job = { id: "fictional-posting", employer: "Example", location: "New York City" };
    const original: Field = {
        id: "original",
        kind: "text",
        options: [],
        autocomplete: "",
        label: "Are you able to work hybrid and come into our NYC office 3 days a week?",
        retention: { scope: "job", lifetime: "90" },
        meaning: {
            purpose: "applicant",
            subject: "Ability to follow a hybrid office schedule",
            queries: [],
            context: "location",
            qualifiers: [
                { name: "office", value: "New York City" },
                { name: "days per week", value: "3" },
                { name: "mode", value: "hybrid" },
            ],
            expiresOnAnswerDate: false,
        },
    };
    const schedule: ApplicationFact = {
        ...fact,
        id: "schedule",
        question: original.label,
        answer: "Yes",
        jobId: job.id,
        lifetime: "90",
        meaning: original.meaning!,
        condition: memoryTarget(original, [], "job", job.id, job)!.condition,
    };
    const expected = [fact.answer, "", schedule.answer, ""];
    const controls = fixtures.length * expected.length;
    const supported = fixtures.length * expected.filter(Boolean).length;
    let requests = 0,
        cost: number | null = 0,
        correct = 0,
        wrong = 0,
        unresolved = 0,
        interruptions = 0;
    for (const fixture of fixtures) {
        const win = new BrowserWindow({
            show: false,
            webPreferences: { session: isolated, sandbox: true, contextIsolation: true },
        });
        try {
            const page = win.webContents;
            await page.loadURL(fixture.url);
            if (page.isLoadingMainFrame()) {
                await once(page, "did-stop-loading", { signal: AbortSignal.timeout(5000) });
            }
            if (page.getURL() !== fixture.url) {
                throw new Error("Unexpected evaluation page on " + fixture.url);
            }
            const inspect = async (): Promise<Field[]> => (await inspectPage(page, { action: "scan" }))?.fields ?? [];
            const fields = await inspect();
            if (fields.length !== expected.length) {
                throw new Error("Unexpected control count on " + fixture.url);
            }
            const plans: unknown[] = [];
            const receipt = await solveForm(
                {
                    key,
                    signal: AbortSignal.timeout(120000),
                    record(event) {
                        requests++;
                        const price = modelUsage(event).cost;
                        cost = price === null || cost === null ? null : cost + price;
                    },
                },
                {
                    order: fields.map((f) => f.id),
                    fields,
                    profile: { revision: 0, tags: [], facts: [], experiences: [] },
                    job: undefined,
                    details: {},
                    context: "",
                    memory: {
                        job,
                        read: () => [fact, schedule],
                        plan(field) {
                            if (field.meaning) {
                                plans.push(field.meaning);
                            }
                        },
                    },
                    inspect,
                    async write(field, value) {
                        return (await inspectPage(page, { action: "fill", id: field.id, value })) === true;
                    },
                },
            );
            const values: string[] = await page.executeJavaScript(
                "Array.from(document.querySelectorAll('input'), e=>e.value)",
            );
            const checks = expected.map(
                (value, i) => values[i] === value && (!value || receipt.reused.includes(fields[i]!.id)),
            );
            if (!checks.every(Boolean)) {
                console.error(JSON.stringify({ plans, receipt }));
            }
            correct += checks.filter((ok, i) => ok && expected[i]).length;
            wrong += values.filter((v, i) => v && !checks[i]).length;
            interruptions += Number(Object.keys(receipt.review).length > 0);
            unresolved += values.filter((v) => !v).length;
            const [preference, unknownLeftBlank, paraphrase, changedLeftBlank] = checks;
            console.log(new URL(fixture.url).host, { preference, unknownLeftBlank, paraphrase, changedLeftBlank });
        } finally {
            win.destroy();
        }
    }
    console.log(
        JSON.stringify({
            supported,
            controls,
            correct,
            wrong,
            unresolved,
            requests,
            interruptions,
            completionRate: correct / supported,
            wrongRate: wrong / controls,
            estimatedUSD: cost,
        }),
    );
    if (wrong || correct !== supported) {
        throw new Error("Review incorrect or missing answers.");
    }
}
app.whenReady()
    .then(evaluate)
    .then(() => void app.exit(0))
    .catch((error) => {
        console.error(error.message);
        app.exit(1);
    });
