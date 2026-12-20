/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Profile
 */

import { strict as assert } from "node:assert";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Session } from "./smoke.ts";

export async function checkSettings({ shell, open, storage }: Session, profile: string, reopen: boolean) {
    await open("Settings");
    const fixtureKey = "synthetic-key-for-isolated-smoke";
    const key = shell.getByLabel("API key", { exact: true });
    await shell.getByText(/GPT-6\.2 Sol with medium reasoning effort/).waitFor();
    assert.equal(await shell.getByLabel("Model ID").count(), 0);
    const usage = shell.getByRole("region", { name: "AI usage" });
    if (storage && reopen) {
        await usage.getByLabel("Usage period").selectOption({ label: "All time" });
        await usage.getByRole("row", { name: /Analyze job gpt-6-luna/ }).waitFor();
        await usage.getByRole("row", { name: /Match fields gpt-6-luna/ }).waitFor();
        await usage.getByText("Import resume").waitFor();
        await usage.getByText("Profile chat").waitFor();
        await usage.getByText("Explore folder").waitFor();
        const rows = await shell.evaluate(() => window.aiSettings.usage(0));
        assert.ok(rows);
        const flow = rows.find((row) => row.feature === "flow");
        assert.ok(flow && flow.requests >= 4 && !flow.failed);
        const decisions = usage.getByRole("row", { name: /Autofill decisions gpt-6-luna/ });
        await decisions.getByText(Math.round(flow.duration / flow.requests) + " ms").waitFor();
        const successful = rows.reduce((n, r) => n + r.requests - r.failed - r.cancelled, 0);
        const tokens = rows.reduce((n, r) => n + (r.input ?? 0) + (r.output ?? 0), 0);
        assert.ok(tokens > 0 && successful > flow.requests);
        await usage.getByText(successful + " successful", { exact: false }).waitFor();
        await usage.getByText(tokens.toLocaleString(), { exact: true }).waitFor();
    } else {
        await usage.getByText("No AI requests recorded for this period.").waitFor();
    }
    if (!storage) {
        await shell.getByText("Storage unavailable", { exact: true }).waitFor();
        assert.equal(await key.count(), 0);
    } else if (!reopen) {
        await key.fill(fixtureKey);
        await shell.getByRole("button", { name: "Save key" }).click();
        await shell.getByText("Key saved", { exact: true }).waitFor();
        assert.equal(await key.inputValue(), "");
        assert.ok(!(await readFile(join(profile, "openai.enc"))).includes(fixtureKey));
    } else {
        await shell.getByText("Key saved", { exact: true }).waitFor();
        assert.equal(await key.inputValue(), "");
        assert.deepEqual(await shell.evaluate(() => window.aiSettings.read()), { state: "configured" });
        await shell.getByRole("button", { name: "Remove key" }).click();
        await shell.getByRole("button", { name: "Confirm removal" }).click();
        await shell.getByText("No key saved", { exact: true }).waitFor();
        await assert.rejects(readFile(join(profile, "openai.enc")), { code: "ENOENT" });
    }
}

export async function checkProfile({ app, shell, open, storage }: Session, reopen: boolean) {
    await open("Career profile");
    const statement = "Designed a cache with a teammate.";
    const imported = "Built a queue.";
    if (!reopen) {
        const fields = { kind: "work", title: "Engineer", organization: "Example", start: "", end: "" };
        await shell.getByRole("button", { name: /^Work experience/ }).click();
        await shell.getByLabel("Job title").fill(fields.title);
        // Loading a sibling page for the first time must not remount either draft.
        await open("Resumes");
        const name = shell.getByLabel("Version name");
        await shell.getByRole("combobox", { name: "Page limit" }).selectOption("1");
        await shell.getByRole("button", { name: "Make one page the default" }).click();
        await shell.getByText(/Page limit saved/).waitFor();
        await shell.getByRole("combobox", { name: "Page limit" }).selectOption("2");
        await name.fill("Unsaved resume");
        await open("Background tasks");
        await shell.getByRole("heading", { name: "Background tasks" }).waitFor();
        const subscription = await shell.evaluateHandle(() => {
            const seen: boolean[] = [];
            const stop = window.browser.tasks(({ paused }) => {
                seen.push(paused);
            });
            return { seen, stop };
        });
        await shell.waitForFunction(({ seen }) => seen[0] === false, subscription);
        await subscription.evaluate(({ stop }) => void stop());
        const pause = shell.getByRole("button", { name: "Pause queue", exact: true });
        await pause.click();
        await shell.getByRole("button", { name: "Resume queue", exact: true }).click();
        await pause.waitFor();
        assert.equal(await subscription.evaluate(({ seen }) => seen.includes(true)), false);
        await subscription.dispose();
        await open("Resumes");
        await name.waitFor();
        assert.equal(await name.inputValue(), "Unsaved resume");
        assert.equal(await shell.getByRole("combobox", { name: "Page limit" }).inputValue(), "2");
        await open("Career profile");
        await shell.getByLabel("Job title").waitFor();
        assert.equal(await shell.getByLabel("Job title").inputValue(), fields.title);
        await shell.getByLabel("Organization").fill(fields.organization);
        await shell.getByRole("button", { name: "Save experience" }).click();
        await shell.getByRole("button", { name: "Add bullet" }).click();
        await shell.getByLabel("Bullet point").fill(statement);
        await shell.getByLabel("Technology", { exact: true }).fill("Redis");
        await shell.getByLabel("Skill", { exact: true }).fill("Cache design");
        await shell.getByLabel("Competency", { exact: true }).fill("Teamwork，teamwork");
        await shell.getByLabel("Source reference").fill("Private note");
        await shell.getByRole("button", { name: "Save bullet" }).click();
        await shell.getByRole("button", { name: "Confirm bullet" }).click();
        await shell.getByText("1 of 1 confirmed").waitFor();
        const star = shell.getByRole("button", { name: "Star bullet" });
        await star.press("Space");
        await shell.getByRole("button", { name: "Star bullet", pressed: true }).waitFor();
        assert.ok(await star.evaluate((button) => button === document.activeElement));
        await shell.getByRole("button", { name: "Back to profile" }).click();
        const folder = join(await app.evaluate(({ app: testApp }) => testApp.getPath("userData")), "sample-career");
        await mkdir(folder);
        await writeFile(join(folder, "resume.md"), "Engineer | Example\n- Built a local index.");
        await writeFile(join(folder, "project-notes.md"), "Engineer | Example\n- Added a second source.");
        await shell.getByRole("button", { name: "Explore folder" }).click();
        await shell.locator(".cp-file input[type=file]").setInputFiles(folder);
        const group = shell.getByRole("region", { name: "Engineer", exact: true });
        await group.getByText("Built a local index.").waitFor();
        await group.getByText("Added a second source.").waitFor();
        await group.getByRole("button", { name: "2 sources" }).click();
        await group.getByText(/project-notes\.md/).waitFor();
        assert.ok(await shell.getByRole("button", { name: /Confirm & import/ }).isDisabled());
        await shell.getByRole("button", { name: "Discard review" }).click();
        await shell.getByRole("button", { name: "Discard suggestions" }).click();
        if (storage) {
            await checkExploration(app, shell, folder);
        }
        await shell.getByRole("button", { name: "Import resume" }).click();
        const quote = fields.title + " | " + fields.organization;
        const text = quote + "\n- " + imported;
        await shell.locator("input[type=file]").setInputFiles({
            name: "private.md",
            mimeType: "text/markdown",
            buffer: Buffer.from(text + "\nprivate@example.com"),
        });
        const consent = shell.getByRole("checkbox", { name: /I agree to send/ });
        const send = shell.getByRole("button", { name: "Send to OpenAI for review" });
        await consent.check();
        await shell.locator(".cp-import textarea").fill(text);
        assert.equal(await consent.isChecked(), false);
        assert.equal(await send.isDisabled(), true);
        if (storage) {
            await app.evaluate(
                (_, { text: testText, fields: testFields, quote: testQuote, imported: testImported }) => {
                    globalThis.fetch = async (_url, init) => {
                        const body = JSON.parse(typeof init?.body === "string" ? init.body : "");
                        if (
                            body.input !== JSON.stringify([{ page: 1, text: testText }]) ||
                            /private\.md|private@example|Private note/.test(
                                typeof init?.body === "string" ? init.body : "",
                            )
                        ) {
                            throw new Error("Unexpected input");
                        }
                        const args = {
                            contacts: [],
                            skills: [],
                            experiences: [
                                {
                                    fields: testFields,
                                    page: 1,
                                    quote: testQuote,
                                    bullets: [{ statement: testImported, page: 1, tags: [] }],
                                },
                            ],
                        };
                        return Response.json({
                            status: "completed",
                            usage: { input_tokens: 20, output_tokens: 10 },
                            output: [
                                {
                                    type: "function_call",
                                    name: "propose_profile_change",
                                    arguments: JSON.stringify(args),
                                },
                            ],
                        });
                    };
                },
                { text, fields, quote, imported },
            );
            await consent.check();
            await send.click();
        } else {
            await shell.getByRole("button", { name: "Review locally" }).click();
        }
        await shell.getByRole("button", { name: "Review later" }).click();
        await shell.getByRole("button", { name: "Review import" }).waitFor();
    } else {
        assert.equal((await shell.evaluate(() => window.career.preferences())).pages, 1);
        await shell.getByRole("button", { name: /^Work experience/ }).click();
        await shell.getByText("Confirmed · Source & review").click();
        await shell.getByText("My recollection · Private note").waitFor();
        await shell.getByRole("button", { name: "Back to profile" }).click();
        await shell.getByRole("button", { name: "Review import" }).click();
        await shell.getByRole("button", { name: "Star bullet" }).click();
        assert.ok(await shell.getByRole("button", { name: /Confirm & import/ }).isDisabled());
        await shell.getByRole("checkbox", { name: imported }).check();
        await shell.getByText("1 starred for AI drafts").waitFor();
        await shell.getByRole("button", { name: "Confirm & import (1)" }).click();
        await shell.getByRole("button", { name: /^Work experience/ }).click();
        await shell.getByText("2 of 2 confirmed").waitFor();
        assert.equal(await shell.getByRole("button", { name: "Star bullet", pressed: true }).count(), 2);
        await shell.getByText("Confirmed · Source & review").last().click();
        await shell.getByText("Existing resume · private.md").waitFor();
        await shell.getByRole("button", { name: "Back to profile" }).click();
        await shell.getByRole("button", { name: "View confirmed highlights" }).click();
        await shell.getByLabel("Filter by tag").selectOption({ label: "Teamwork" });
        await shell.getByText(statement, { exact: true }).waitFor();
        assert.equal(await shell.getByText("Private note").count(), 0);
    }
}

async function checkExploration(app: Session["app"], shell: Session["shell"], folder: string) {
    const root = join(folder, "agent");
    await mkdir(root);
    const content = "Career ".repeat(12000) + "end of document";
    await writeFile(
        join(root, "resume.json"),
        JSON.stringify({
            metadata: content,
            projects: [{ name: "Index", highlights: ["Shipped offline search."] }],
        }),
    );
    await writeFile(join(root, "notes.md"), "Project: Index\n- Documented search syntax.");
    await app.evaluate(
        ({ dialog }, { root: testRoot, content: testContent }) => {
            const picker = dialog.showOpenDialog;
            dialog.showOpenDialog = async () => {
                dialog.showOpenDialog = picker;
                return { canceled: false, filePaths: [testRoot] };
            };
            const turns = [
                ["list_directory", { directory: 0, offset: 0 }],
                ["read_documents", { files: [1] }],
                ["read_documents", { files: [2] }],
                ["propose_profile_change", { sources: [] }],
            ] as const;
            let call = 0;
            globalThis.fetch = async (_url, init) => {
                const body = typeof init?.body === "string" ? init.body : "";
                const [name, args] = turns[call++]!;
                if (
                    body.includes(testRoot) ||
                    body.includes("Private note") ||
                    (call === 4 && (!body.includes(testContent) || !body.includes("Documented search syntax.")))
                ) {
                    throw new Error("Unexpected discovery input");
                }
                const item = {
                    type: "function_call",
                    id: "fc_" + call,
                    call_id: "read_" + call,
                    name,
                    arguments: JSON.stringify(args),
                };
                const response = { status: "completed", output: [item] };
                const events = [
                    { type: "response.output_item.done", output_index: 0, item },
                    { type: "response.completed", response },
                ];
                return new Response(events.map((event) => "data: " + JSON.stringify(event) + "\n\n").join(""), {
                    headers: { "Content-Type": "text/event-stream" },
                });
            };
        },
        { root, content },
    );
    const button = (name: string) => shell.getByRole("button", { name, exact: true });
    await button("Explore folder").click();
    await button("Explore with OpenAI instead").click();
    await button("Choose a folder").click();
    await button("Allow & start exploration").click();
    await shell.getByText("Shipped offline search.").waitFor();
    await button("Discard review").click();
    await button("Discard suggestions").click();
}

export async function checkChat({ app, shell, open, storage }: Session) {
    const link = shell.getByLabel("Open a link or ask Profile Agent");
    await link.fill("https:/broken?token=private-link");
    await link.press("Enter");
    await shell.getByText("Check the HTTPS link or remove it from your message.").waitFor();
    if (storage) {
        await app.evaluate(() => {
            let calls = 0;
            globalThis.fetch = async (_url, init) => {
                calls++;
                const body = typeof init?.body === "string" ? init.body : "";
                if (/private-link|Private note|Chicago/.test(body) || /Designed a cache/.test(body) !== (calls === 3)) {
                    throw new Error("Unexpected input");
                }
                const project = {
                    entry: 0,
                    kind: "project",
                    title: "Offline search",
                    organization: null,
                    start: "",
                    end: "",
                    summary: "",
                };
                let args;
                if (calls === 1) {
                    args = { reply: "Review this project.", bullets: [], entries: [project] };
                } else if (calls === 2) {
                    args = {};
                } else {
                    args = {
                        reply: "Review these changes.",
                        entries: [
                            { ...project, entry: 1, title: "Local search" },
                            {
                                ...project,
                                entry: 2,
                                kind: "work",
                                title: "Engineer",
                                organization: "Example",
                                summary: "Cache design",
                            },
                        ],
                        bullets: [{ entry: 1, bullet: 0, statement: "Built offline search." }],
                    };
                }
                const item = {
                    type: "function_call",
                    id: "fc_chat" + calls,
                    call_id: "call_chat" + calls,
                    name: calls === 2 ? "review_profile" : "reply_to_profile_chat",
                    arguments: JSON.stringify(args),
                };
                const response = {
                    status: "completed",
                    output: [item],
                    usage: { input_tokens: 200, output_tokens: 50, total_tokens: 250 },
                };
                const events = [
                    { type: "response.output_item.done", output_index: 0, item },
                    { type: "response.completed", response },
                ];
                return new Response(events.map((event) => "data: " + JSON.stringify(event) + "\n\n").join(""), {
                    headers: { "Content-Type": "text/event-stream" },
                });
            };
        });
        await link.fill("添加独立项目 Offline search");
        await shell.getByRole("button", { name: "Send", exact: true }).waitFor();
        await link.press("Enter");
        const confirm = shell.getByRole("button", { name: "Confirm update" });
        await confirm.waitFor();
        const before = await shell.evaluate(() => window.career.read());
        assert.ok(before.ok && !before.profile.experiences.some((e) => e.kind === "project"));
        await confirm.click();
        await shell.getByText("Saved to profile", { exact: true }).waitFor();
        assert.equal(await link.inputValue(), "");
        await link.fill("帮我优化整个 profile，并为刚才的项目添加一条要点");
        await link.press("Enter");
        await confirm.waitFor();
        await shell.getByText("Suggestion 1 of 3").waitFor();
        await confirm.click();
        await shell.getByText("Suggestion 2 of 3").waitFor();
        const partial = await shell.evaluate(() => window.career.read());
        assert.ok(
            partial.ok &&
                partial.profile.experiences[0]!.title === "Local search" &&
                partial.profile.facts.length === 1,
        );
        await shell.getByRole("button", { name: "Skip", exact: true }).click();
        await shell.getByText("Suggestion 3 of 3").waitFor();
        await shell.getByRole("heading", { name: /Add bullet.*Local search/ }).waitFor();
        await confirm.click();
        await shell.getByText("2 saved · 1 skipped · 0 pending").waitFor();
        const updated = await shell.evaluate(() => window.career.read());
        assert.ok(updated.ok);
        assert.equal(updated.profile.revision, partial.profile.revision + 1);
        assert.ok(!updated.profile.experiences.find((e) => e.kind === "work")?.summary);
        assert.equal(updated.profile.facts.find((f) => f.statement === "Built offline search.")?.status, "unconfirmed");
        await link.fill("www.linkedin.com/jobs/search");
        await link.press("Enter");
        await shell.waitForFunction(
            () =>
                document.querySelector<HTMLInputElement>(".address input")?.value ===
                "https://www.linkedin.com/jobs/search",
        );
        await shell.getByRole("button", { name: "Close Job search", exact: true }).click();
        await open("New tab");
        await shell.getByText("2 saved · 1 skipped · 0 pending").waitFor();
        await shell.getByRole("button", { name: "End chat" }).click();
        await open("Career profile");
        await shell.getByRole("button", { name: /^Projects.*1$/ }).waitFor();
        await open("New tab");
    }
}
