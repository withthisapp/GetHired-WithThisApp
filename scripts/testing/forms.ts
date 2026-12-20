/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Forms
 */

import { strict as assert } from "node:assert";
import { setTimeout as delay } from "node:timers/promises";
import type { Session } from "./smoke.ts";

async function waitForControl(current: Session["current"], expression: string, expected: string) {
    for (let attempt = 0; attempt < 100; attempt++) {
        if ((await current(expression)) === expected) {
            return;
        }
        await delay(40);
    }
    assert.equal(await current(expression), expected);
}

export async function checkFields({ app, shell, current, storage, panel }: Session) {
    await current(`
        document.querySelector("#answer").setAttribute("aria-label", "City");
        document.body.insertAdjacentHTML("beforeend", '<input type="password" aria-label="Password"><input type="hidden" aria-label="Token">');
    `);
    await shell.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    assert.equal((await shell.evaluate(() => window.assistant.run({ action: "scan" }))).kind, "error");
    await current('document.querySelector("[type=password]").remove()');
    const assistant = shell.getByRole("button", { name: "Assistant", exact: true });
    await assistant.click();
    await panel.getByText("Review form", { exact: true }).click();
    const city = panel.getByRole("textbox", { name: "City", exact: true });
    await city.waitFor();
    assert.equal(await city.inputValue(), "Madison");
    await panel.getByRole("button", { name: "My details" }).click();
    const savedCity = panel.getByLabel("City", { exact: true }).filter({ visible: true });
    await savedCity.fill("Chicago");
    await savedCity.press("Enter");
    await panel.getByText("Contact details saved on this device.").waitFor();
    assert.equal(await city.inputValue(), "Chicago");
    await city.fill("Unsent");
    await assistant.click();
    await assistant.press("Enter");
    await city.waitFor();
    assert.equal(await city.inputValue(), "Unsent");
    assert.equal(await shell.evaluate(() => localStorage.getItem("assistant-contact-v1")), null);
    if (storage) {
        await app.evaluate(() => {
            globalThis.fetch = async (url, init) => {
                const raw = typeof init?.body === "string" ? init.body : "";
                if (/Private note|Chicago|Expected salary|Already entered|Do not send|123456/.test(raw)) {
                    throw new Error("Unexpected disclosure");
                }
                const body = JSON.parse(raw);
                const getRequestURL = () => {
                    if (typeof url === "string") {
                        return url;
                    }
                    if (url instanceof URL) {
                        return url.href;
                    }
                    return url.url;
                };
                if (getRequestURL().endsWith("/decisions")) {
                    if (body.questions[0].name === "country") {
                        return Response.json({
                            answers: [
                                { name: "country", type: "choice", choice: "United States", confidence: 1 },
                                ...body.questions
                                    .slice(1)
                                    .map(({ name }: { name: string }) => ({ name, type: "predicate", probability: 1 })),
                            ],
                        });
                    }
                    if (body.questions[0].name === "action") {
                        const { candidate } = JSON.parse(body.input);
                        const answers = body.questions.map(({ name }: { name: string }) =>
                            name === "action"
                                ? { type: "choice", name, choice: candidate, confidence: 0.99 }
                                : { type: "predicate", name, probability: 0.99 },
                        );
                        return Response.json({ answers, usage: { input_tokens: 100, output_tokens: 0 } });
                    }
                    const answers =
                        body.questions[0].type === "predicate"
                            ? body.questions.map(({ name }: { name: string }) => ({
                                  type: "predicate",
                                  name,
                                  probability: 0.99,
                              }))
                            : JSON.parse(body.input).flatMap(
                                  ({ field, label, section }: { field: string; label: string; section?: string }) => {
                                      let choice;
                                      if (section) {
                                          if (label === "Employer") {
                                              choice = "organization";
                                          } else {
                                              choice = "title";
                                          }
                                      } else if (label === "Why this role?") {
                                          choice = "question";
                                      } else if (label === "Other information") {
                                          choice = undefined;
                                      } else {
                                          choice = "fact";
                                      }
                                      return choice ? [{ name: field, type: "choice", choice, confidence: 0.99 }] : [];
                                  },
                              );
                    return Response.json({ answers, usage: { input_tokens: 100, output_tokens: 0 } });
                }
                const name = body.tools[0].name;
                const prompt = body.input.find((m: { role: string }) => m.role === "user");
                const input = JSON.parse(prompt.content[0].text);
                if (
                    name === "draft_answer" &&
                    !input.task.includes("Cover Letter") &&
                    (!input.task.includes("Why this role") ||
                        !input.task.includes("Requirements") ||
                        JSON.parse(input.task).context !== "Keep it concise." ||
                        JSON.parse(input.task).maxCharacters !== 120 ||
                        input.evidence[0].statement !== "Designed a cache with a teammate.")
                ) {
                    throw new Error("Missing context");
                }
                let args;
                if (name === "review_matches") {
                    args = { accept: ["f0"] };
                } else if (name === "draft_answer") {
                    const text =
                        JSON.parse(input.task).context === "Emphasize teamwork."
                            ? "A teammate and I designed a cache."
                            : "I designed a cache with a teammate.";
                    args = { text, sources: [input.evidence[0].id] };
                } else {
                    args = {
                        title: "Engineer",
                        requirements: [{ text: "Redis", required: true, sources: [], question: "" }],
                        bullets: [{ id: input.evidence[0].id, fit: "core", outcome: "" }],
                    };
                }
                const item = {
                    type: "function_call",
                    id: "fc_job",
                    call_id: "call_job",
                    name,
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
        const analysis = await shell.evaluate(() => window.assistant.run({ action: "analyze", text: "Redis" }));
        assert.equal(analysis.kind, "report");
    }
    const snapshot = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(snapshot.kind === "fields");
    assert.equal(snapshot.fields.length, 1);
    const fieldId = snapshot.fields[0]!.id;
    await current('document.querySelector("#answer").replaceWith(document.querySelector("#answer").cloneNode())');
    const stale = await shell.evaluate((id) => window.assistant.run({ action: "fill", id, value: "Stale" }), fieldId);
    assert.equal(stale.kind, "error");
    await shell.locator('[id="' + fieldId + '"]').waitFor({ state: "detached" });
    await city.fill("Chicago");
    assert.equal(await current('document.querySelector("#answer").value'), "");
    await panel.getByRole("button", { name: "Fill field" }).click();
    await waitForControl(current, 'document.querySelector("#answer").value', "Chicago");
    if (storage) {
        const select = panel.getByLabel("Application package");
        await select.selectOption({ index: 1 });
        await panel.getByText(/^Selected job ·/).waitFor();
    }
    await assistant.click();
}

export async function checkApplication(session: Session) {
    const { shell, app, current, panel, storage, action, replace, open } = session;
    await action("Verification needed").click();
    await replace(
        "<header><button>Sign In</button></header><h2>My Information · Step 1 of 5</h2>" +
            '<input aria-label="Full name✱"><input name="emailAddress" aria-label="Email✱"><button>Next</button>',
    );
    await action("Review & fill").waitFor();
    const guest = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(guest.kind === "fields" && guest.token && guest.fields.length === 2);
    await replace('<h2>My experience</h2><input aria-label="Employer"><button>Next</button>');
    const stale = await shell.evaluate(
        (token) => window.assistant.run({ action: "plan", token, job: false }),
        guest.token,
    );
    assert.equal(stale.kind, "error");
    if (storage) {
        await action("Review & fill").waitFor();
        await panel.getByText(/^Selected job ·/).waitFor();
    }
    const posting =
        '<h1 data-company-name>Example</h1><div class="location">Boston</div><h2 data-automation-id="jobPostingHeader">Engineer</h2>' +
        "<section><h2>Job description</h2>Requirements: Redis " +
        "Experience ".repeat(18) +
        "</section>";
    await replace(posting);
    await panel.getByRole("heading", { name: "Job & resume" }).waitFor();
    await panel.getByRole("button", { name: "Close assistant" }).click();
    await panel.waitFor({ state: "hidden" });
    // A site can temporarily remove and rebuild the same job during an update.
    await replace("<h1>Company</h1>");
    await action("Assistant").waitFor();
    await replace(posting);
    await action("Prepare resume").waitFor();
    assert.equal(await action("Prepare resume").getAttribute("aria-expanded"), "false");
    await replace(
        posting +
            '<div role="dialog"><h2>Apply for this job</h2><input aria-label="First name"><button>Submit application</button></div>',
    );
    await action("Review & fill").waitFor();
    await panel.getByLabel("First name", { exact: true }).filter({ visible: true }).waitFor();
    assert.equal(await current("document.querySelector('input').value"), "");
    const result = await shell.evaluate(() => window.assistant.run({ action: "detect" }));
    assert.ok(result.kind === "context" && result.posting?.title === "Engineer");
    const first = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(first.kind === "fields");
    await current('document.querySelector("section").append(" Additional requirements.")');
    const changed = await shell.evaluate(
        (id) => window.assistant.run({ action: "fill", id, value: "Previous job" }),
        first.fields[0]!.id,
    );
    assert.equal(changed.kind, "error");
    if (storage) {
        assert.ok(
            await shell.evaluate(async () =>
                window.career.savePreferences({
                    ...(await window.career.preferences()),
                    answerContext: "Keep it concise.",
                }),
            ),
        );
        // The posting can disappear before the applicant opens the actual form.
        await replace(
            '<h2>Apply for this job</h2><input aria-label="City"><textarea aria-label="Why this role?" maxlength="120"></textarea>' +
                '<input aria-label="Expected salary"><input aria-label="Do not send" value="Already entered">' +
                '<input aria-label="First name"><button onclick="document.title=this.textContent">Submit application</button>',
        );
        await panel.getByLabel("Why this role?").waitFor();
        await panel.getByLabel("First name", { exact: true }).filter({ visible: true }).fill("Manual edit");
        await panel.getByText("Start autofill", { exact: true }).click();
        await panel.getByText(/2 fields filled/).waitFor();
        const autofillDetails = panel.getByText("Autofill details", { exact: true });
        await autofillDetails.click();
        await panel.getByText(/s active · [1-9]\d* AI requests?$/).waitFor();
        await panel.getByText("2 of 2 field writes verified (100%)").waitFor();
        await panel.getByText("2 of 4 fields left for review (50%)").waitFor();
        await autofillDetails.click();
        assert.deepEqual(await current("Array.from(document.querySelectorAll('input,textarea'), e => e.value)"), [
            "Chicago",
            "I designed a cache with a teammate.",
            "",
            "Already entered",
            "",
        ]);
        assert.equal(await current("document.title"), "Employer application");
        const jobId = await panel.getByLabel("Application package").inputValue();
        const job = await shell.evaluate(
            (testJobId) => window.assistant.run({ action: "load", jobId: testJobId }),
            jobId,
        );
        assert.ok(
            job.kind === "report" && job.report.selection.pages === 1 && job.report.selection.highlights.length === 1,
        );
        assert.equal(job.materials?.url, "https://apply.example/form");
        await current("document.querySelector('textarea').select()");
        await app.evaluate(async ({ BrowserWindow }) => {
            const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
            const child = view.children.at(-1) as Electron.WebContentsView | undefined;
            await (child ?? view).webContents.insertText("I built a cache with a teammate.");
        });
        await current("document.querySelector('textarea').blur()");
        await replace(
            '<h2>My experience</h2><fieldset><legend>Work experience</legend><input aria-label="Employer"></fieldset><button>Next</button>',
        );
        await panel.getByText(/1 field filled/).waitFor();
        assert.equal(await current("document.querySelector('input').value"), "Example");
        await replace(
            '<h2>My experience · Step 2 of 3</h2><section aria-label="Work experience"><button type="button" ' +
                "onclick=\"this.insertAdjacentHTML('beforebegin','<fieldset><input aria-label=Employer><input aria-label=Title></fieldset>')\">Add</button></section><button>Next</button>",
        );
        await panel.getByText(/2 fields filled/).waitFor();
        assert.equal(await current("document.querySelector('fieldset input').value"), "Example");
        assert.equal(await current("document.querySelectorAll('fieldset input')[1].value"), "Engineer");
        await replace(
            '<h2>Apply for this job</h2><input aria-label="Are you authorized to work in the United States?">' +
                '<input aria-label="Will you now or in the future require visa sponsorship?"><button type="submit">Submit application</button>',
        );
        const country = panel.locator("form.ga-card");
        await country.getByLabel("Authorized to work").selectOption("Yes");
        await country.getByLabel("Needs sponsorship now").selectOption("No");
        await country.getByLabel("Needs future sponsorship").selectOption("Yes");
        await country.getByLabel("Reuse in this country").selectOption("yes");
        await country.getByText("Save country preferences").click();
        await panel.getByText("2 / 2 fields filled.", { exact: false }).waitFor();
        assert.deepEqual(await current("Array.from(document.querySelectorAll('input'),e=>e.value)"), ["Yes", "Yes"]);
        await replace('<h2>Apply for this job</h2><input aria-label="Current CTC" onchange="this.value=\'\'">');
        const pay = panel.getByLabel("Current CTC", { exact: true });
        const saveRule = panel.getByRole("button", { name: "Save rule & fill" });
        await saveRule.waitFor();
        await pay.fill("123456");
        await saveRule.click();
        await panel.getByText(/Field changed or rejected/).waitFor();
        assert.equal((await shell.evaluate(() => window.career.readDetails()))?.compensation, undefined);
        await replace('<h2>Apply for this job</h2><input aria-label="Current annual CTC">');
        await saveRule.waitFor();
        await panel.getByLabel("Current annual CTC", { exact: true }).fill("123456");
        await saveRule.click();
        await panel.getByText(/Answer saved and field filled/).waitFor();
        const details = await shell.evaluate(() => window.career.readDetails());
        assert.equal(details?.compensation?.[0]!.amount, "123456");
        await replace('<h2>Apply for this job</h2><input aria-label="Have you previously worked at Example?">');
        await saveRule.waitFor();
        await panel.getByLabel("Have you previously worked at Example?", { exact: true }).selectOption("No");
        await saveRule.click();
        await panel.getByText(/Answer saved and field filled/).waitFor();
        assert.equal((await shell.evaluate(() => window.career.readDetails()))?.employment?.[0]!.previous, "No");
        await replace('<h2>Apply for this job</h2><input aria-label="Can you work in the office 3 days per week?">');
        await saveRule.waitFor();
        await panel.locator(".ga-card input[type=number]").fill("2");
        await panel.getByText("Will answer No").waitFor();
        await saveRule.click();
        await panel.getByText(/Answer saved and field filled/).waitFor();
        assert.equal((await shell.evaluate(() => window.career.readDetails()))?.arrangements?.[0]!.days, 2);
        await replace(
            '<h2>Apply for this job</h2><input aria-label="Do you currently need visa sponsorship?">' +
                '<input aria-label="Present CTC"><input type="file" aria-label="Cover Letter" accept=".pdf"><input type="file" aria-label="Resume" accept=".pdf">',
        );
        await panel.getByText(/2 fields filled/).waitFor();
        assert.deepEqual(await current("Array.from(document.querySelectorAll('input:not([type=file])'),e=>e.value)"), [
            "No",
            "123456",
        ]);
        const files = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(files.kind === "fields" && files.resume);
        const letter = files.fields.find((f) => f.letter);
        assert.ok(letter);
        const attach = (id: string, reviewed?: string) =>
            shell.evaluate((request) => window.assistant.run({ action: "letter", ...request }), {
                jobId,
                id,
                reviewed,
            });
        assert.equal((await attach(letter.id)).kind, "error");
        assert.ok(
            await shell.evaluate(async () =>
                window.career.saveDetails({ ...(await window.career.readDetails()), letter: "preview" }),
            ),
        );
        const tone = (answerContext: string) =>
            shell.evaluate(
                async (context) =>
                    window.career.savePreferences({ ...(await window.career.preferences()), answerContext: context }),
                answerContext,
            );
        const concise = await attach(letter.id);
        assert.ok(concise.kind === "answer");
        assert.ok(await tone("Emphasize teamwork."));
        const teamwork = await attach(letter.id);
        assert.ok(teamwork.kind === "answer" && teamwork.text !== concise.text);
        assert.ok(await tone("Keep it concise."));
        const reused = await attach(letter.id);
        assert.ok(reused.kind === "answer" && reused.text === concise.text);
        assert.deepEqual(
            reused.sources.map((source) => source.id),
            concise.sources.map((source) => source.id),
        );
        const restored = await shell.evaluate((id) => window.assistant.run({ action: "load", jobId: id }), jobId);
        assert.ok(restored.kind === "report" && restored.materials?.coverLetter === concise.text);
        assert.equal(restored.materials.answers.filter((a) => a.question === "Cover Letter").length, 2);
        assert.equal((await attach(letter.id, teamwork.text)).kind, "error");
        assert.equal((await attach(files.resume)).kind, "error");
        assert.equal((await attach(letter.id, reused.text)).kind, "progress");
        assert.ok(
            await shell.evaluate(async () =>
                window.career.saveDetails({ ...(await window.career.readDetails()), letter: "attach" }),
            ),
        );
        assert.deepEqual(
            await current("Array.from(document.querySelectorAll('input[type=file]'),e=>e.files[0]?.name || '')"),
            ["Cover Letter.pdf", ""],
        );
        await current(`document.querySelector('input[type=file]').outerHTML =
            '<input type="file" aria-label="Cover Letter" accept=".pdf" onchange="this.remove()">'`);
        const removed = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(removed.kind === "fields");
        assert.equal((await attach(removed.fields.find((f) => f.letter)!.id)).kind, "error");
        await current(`document.body.insertAdjacentHTML('beforeend', '<h3>ERROR</h3>')`);
        const failedUpload = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(failedUpload.kind === "fields" && failedUpload.step === removed.step && !failedUpload.next);
        await current("document.body.lastElementChild.remove()");
        assert.ok(
            await shell.evaluate(async () =>
                window.career.saveDetails({ ...(await window.career.readDetails()), letter: undefined }),
            ),
        );
        await panel.getByRole("button", { name: "Stop autofill" }).click();
        const answers = await shell.evaluate(() => window.career.answers());
        assert.deepEqual(
            answers?.map((a) => [a.jobId, a.question, a.answer]),
            [[jobId, "Why this role?", "I built a cache with a teammate."]],
        );
        await panel.getByRole("button", { name: "My details" }).click();
        const jobMemory = panel.locator(".cp-answers");
        await jobMemory.locator("summary").click();
        await jobMemory.getByLabel("Memory scope").selectOption("job");
        await jobMemory.getByText("Remove answer").click();
        await jobMemory.getByText("Confirm removal").click();
        await jobMemory.getByText("Answer removed.").waitFor();
        await panel.getByRole("button", { name: "Review form" }).click();
        // An inconclusive model decision must stay manual across panel remounts.
        await replace(
            '<h2>Apply for this job</h2><input aria-label="Other information">' +
                '<fieldset><legend>Work experience</legend><input aria-label="Job title"></fieldset>',
        );
        await panel.getByText("Match fields", { exact: true }).click();
        const manual = panel
            .locator(".ga-card")
            .filter({ hasText: "Other information" })
            .getByRole("button", { name: "Show on site" });
        await manual.waitFor();
        assert.equal(await current("document.querySelector('fieldset input').value"), "");
        await action("Review & fill").click();
        await action("Review & fill").press("Enter");
        await manual.waitFor();
        console.log(
            "Verified autofill with a captured posting, confirmed evidence, a protected field, an edited field and a second application step.",
        );
    }
    const question =
        '<h2>Apply for this job</h2><input aria-label="Notice period"><input aria-label="Expected salary">';
    await replace(question);
    const notice = panel.locator(".ga-card").getByLabel("Notice period", { exact: true });
    await panel.getByLabel("Review questions").selectOption("questions");
    await notice.fill("Two weeks");
    const card = panel.locator(".ga-card").filter({ hasText: "Notice period" });
    assert.equal(await card.getByLabel("Remember this answer").inputValue(), "shared");
    assert.equal(await card.getByLabel("Ask again").inputValue(), "90");
    await card.getByLabel("Ask again").selectOption("30");
    await action("Review & fill").click();
    await action("Review & fill").press("Enter");
    assert.equal(await card.getByLabel("Remember this answer").inputValue(), "shared");
    assert.equal(await notice.inputValue(), "Two weeks");
    assert.equal(await card.getByLabel("Ask again").inputValue(), "30");
    await card.getByText("Save & fill").click();
    await panel.getByText(/Answer saved and field filled/).waitFor();
    assert.equal(await current("document.querySelector('input').value"), "Two weeks");
    await replace(question);
    await panel.getByText(/Saved preference · Notice period/).waitFor();
    assert.equal(await notice.inputValue(), "Two weeks");
    assert.equal(await current("document.querySelector('input').value"), "");
    const salary = panel.getByLabel("Expected salary", { exact: true });
    await salary.fill("Discuss");
    await panel.getByText("Confirm & fill").click();
    await waitForControl(current, `document.querySelector('input[aria-label="Expected salary"]').value`, "Discuss");
    assert.equal((await shell.evaluate(() => window.career.answers()))?.length, 1);
    await replace("<h2>Application submitted</h2>");
    await action("Applied").waitFor();
    if (storage) {
        await panel.getByText(/Previously tracked · Applied/).waitFor();
        const records = (await shell.evaluate(() => window.assistant.track({ action: "list" }))).records!;
        assert.equal(records.length, 1);
        assert.equal(records[0]!.status, "Applied");
        const details = await shell.evaluate((id) => window.assistant.track({ action: "detail", id }), records[0]!.id);
        assert.ok(details.item?.report?.requirements.length);
        assert.ok(
            details.item.answers.some(
                (a) =>
                    a.question === "Why this role?" &&
                    a.draft === "I designed a cache with a teammate." &&
                    a.answer === "I built a cache with a teammate.",
            ),
        );
        assert.doesNotMatch(JSON.stringify(details.item.answers), /salary|Chicago|Already entered/i);
    }
    const defaults = await shell.evaluate(() => window.career.preferences());
    assert.ok(defaults.learn && defaults.reuse);
    assert.ok(
        await shell.evaluate(
            async (prefs) =>
                window.career.savePreferences({
                    ...prefs,
                    upload: true,
                    reuse: true,
                    autoNext: true,
                    autoStart: true,
                    learn: true,
                }),
            defaults,
        ),
    );
    await replace('<iframe width="600" height="320" src="https://boards.greenhouse.io/embed/application"></iframe>');
    await action("Review & fill").waitFor();
    await panel.getByText(/Greenhouse · boards.greenhouse.io/).waitFor();
    await panel.getByText(/Continuing to the next step/).waitFor();
    await panel.getByText(/1 field filled/).waitFor();
    const completed = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(
        completed.kind === "fields" &&
            !completed.next &&
            !completed.fields.length &&
            completed.step?.includes("Step 2 of 2"),
    );
    await replace(
        '<h2>Apply for this job</h2><input aria-label="City" pattern="Nope"><input aria-label="City">' +
            '<fieldset><legend>Notice period</legend><label><input type="radio" name="notice">Two weeks</label>' +
            '<label><input type="radio" name="notice">One month</label></fieldset><input type="checkbox" aria-label="I agree to the terms">' +
            '<input role="combobox" aria-label="City" aria-controls="cities"><div role="listbox" id="cities">' +
            '<span role="option" onclick="document.querySelector(&quot;[role=combobox]&quot;).value=this.textContent">Chicago</span></div>',
    );
    await panel.getByText(/form moved to a different frame/).waitFor();
    assert.equal(await current("document.querySelectorAll('input')[1].value"), "");
    await panel.getByText("Start autofill", { exact: true }).click();
    await panel.getByText(/3 fields filled/).waitFor();
    await panel.getByLabel("Review questions").getByText("All remaining (2)").waitFor({ state: "attached" });
    assert.deepEqual(
        await current("Array.from(document.querySelectorAll('input'), e => e.type === 'text' ? e.value : e.checked)"),
        ["", "Chicago", true, false, false, "Chicago"],
    );
    await panel.getByRole("button", { name: "Stop autofill" }).click();
    await replace('<h2>Job application</h2><input aria-label="Notice period"><input aria-label="Expected salary">');
    await notice.waitFor();
    async function enterOnSite(index: number, text: string) {
        await current("document.querySelectorAll('input')[" + index + "].focus()");
        await app.evaluate(async ({ BrowserWindow }, testText) => {
            const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
            const child = view.children.at(-1) as Electron.WebContentsView | undefined;
            await (child ?? view).webContents.insertText(testText);
        }, text);
        await current("document.querySelectorAll('input')[" + index + "].blur()");
    }
    await enterOnSite(0, "Three weeks");
    await panel.getByText(/Your answer changed/).waitFor();
    assert.deepEqual(
        (await shell.evaluate(() => window.career.answers()))?.map((item) => [
            item.answer,
            item.proposed,
            item.lifetime,
        ]),
        [["Two weeks", "Three weeks", "30"]],
    );
    await replace(question);
    await panel.getByText("Two different answers").waitFor();
    assert.equal(await notice.inputValue(), "");
    await notice.fill("Four weeks");
    await card.getByLabel("Remember this answer").selectOption("shared");
    assert.equal(await card.getByText("Save & fill").isDisabled(), true);
    await card.getByLabel(/Replace the saved answer/).check();
    await card.getByText("Save & fill").click({ trial: true });
    await replace(
        '<h2>Job application</h2><h3>Step 1 of 3</h3><input aria-label="City" value="Chicago"><button type="submit">Next</button>',
    );
    const forbidden = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(forbidden.kind === "fields" && !forbidden.next);
    assert.ok(await shell.evaluate((prefs) => window.career.savePreferences(prefs), defaults));
    await replace(
        "<h2>Job application</h2><fieldset><legend>Need sponsorship? *</legend>" +
            '<button onclick="document.title=1">Yes</button><button>No</button></fieldset>' +
            '<input aria-label="GitHub URL" required><input aria-label="Preferred First Name">' +
            '<input aria-label="State" role="combobox" aria-controls="states">' +
            '<div role="listbox" id="states"><span role="option">IL</span></div>',
    );
    const controls = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(controls.kind === "fields");
    const questionGroup = controls.fields.find((f) => f.label === "Need sponsorship?");
    assert.ok(questionGroup?.siteOnly && questionGroup.required);
    const state = controls.fields.find((f) => f.label === "State");
    assert.ok(state);
    const refused = await shell.evaluate(
        (id) => window.assistant.run({ action: "fill", id, value: "Illinois" }),
        state.id,
    );
    assert.equal(refused.kind, "error");
    await panel.locator(".ga-card").getByLabel("GitHub URL", { exact: true }).fill("https://example.invalid/qa");
    const preferred = panel.locator(".ga-card").filter({ hasText: "Preferred First Name" });
    await preferred.getByLabel("Preferred First Name", { exact: true }).fill("Avery");
    assert.equal(await preferred.getByLabel("Remember this answer").inputValue(), "preferredName");
    await preferred.getByLabel("Remember this answer").selectOption("");
    await preferred.getByLabel("Preferred First Name", { exact: true }).fill("Aves");
    await panel.getByText("Apply my answers (2)").click();
    await panel.getByText("2 of 2 answers filled. Check the site.").waitFor();
    const updated = await shell.evaluate(() => window.career.readDetails());
    assert.equal(updated?.github, "https://example.invalid/qa");
    assert.notEqual(updated.preferredName, "Aves");
    const progress = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(progress.kind === "fields" && progress.completed === 2 && progress.requiredComplete === 1);
    const unconfirmed = progress.fields.find((f) => f.label === "State");
    assert.ok(unconfirmed?.unverified && unconfirmed.issue);
    const stateCard = panel.locator(".ga-card").filter({ hasText: "Selection not verified" });
    await stateCard.getByText(unconfirmed.issue).waitFor();
    await stateCard.getByText("Show on site").click();
    await waitForControl(current, "document.activeElement.getAttribute('aria-label')", "State");
    await panel.getByText("Field focused on the site.").waitFor();
    await replace(
        '<h2>Job application</h2><fieldset aria-label="Travel required">' +
            '<button type="button" aria-pressed="false" onclick="this.dataset.clicked=1">Yes</button>' +
            '<button type="button" aria-pressed="false">No</button></fieldset>',
    );
    const grouped = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(grouped.kind === "fields");
    const travel = grouped.fields.find((f) => f.label === "Travel required");
    assert.ok(travel && !travel.siteOnly);
    await shell.evaluate((id) => window.assistant.run({ action: "fill", id, value: "No" }), travel.id);
    const shown = await shell.evaluate((id) => window.assistant.run({ action: "reveal", id }), travel.id);
    assert.ok(shown.kind === "revealed" && shown.focused);
    assert.equal(await current("document.activeElement === document.querySelector('fieldset button')"), true);
    assert.equal(await current("document.querySelector('fieldset button').hasAttribute('data-clicked')"), false);
    const ordinary =
        '<h2>Job application</h2><input aria-label="Number of completed integrations" onchange="this.remove()">' +
        '<input aria-label="Phone extension"><input aria-label="Expected salary">';
    await replace(ordinary);
    await panel.getByLabel("Number of completed integrations").waitFor();
    await enterOnSite(2, "Private");
    await enterOnSite(1, "123");
    await enterOnSite(0, "17");
    await panel.getByText(/2 \/ 2 complete/).waitFor();
    assert.equal((await shell.evaluate(() => window.career.readDetails()))?.extension, "123");
    assert.deepEqual(
        (await shell.evaluate(() => window.career.answers()))?.map((a) => a.answer),
        ["17", "Two weeks"],
    );
    await replace('<h2>Apply for this job</h2><input aria-label="Number of completed integrations">');
    await panel.getByText(/Saved preference · Number of completed integrations/).waitFor();
    await panel.getByText("Start autofill", { exact: true }).click();
    await panel.getByText(/1 field filled/).waitFor();
    assert.equal(await current("document.querySelector('input').value"), "17");
    await panel.getByRole("button", { name: "Stop autofill" }).click();
    await panel.getByRole("button", { name: "My details" }).click();
    const memory = panel.locator(".cp-answers");
    await memory.locator("summary").click();
    await memory.getByLabel("Memory scope").selectOption("shared");
    assert.equal(await memory.locator(".cp-answer").count(), 2);
    await memory.getByLabel("Search memory").fill("integrations");
    await memory.getByText("Remove answer").click();
    await memory.getByText("Confirm removal").click();
    await memory.getByText("Answer removed.").waitFor();
    await panel.getByRole("button", { name: "Review form" }).click();
    console.log("Verified learning ordinary site edits, reuse, sensitive exclusions and removal from the assistant.");
    for (const [platform, url, labels] of [
        ["Lever", "jobs.lever.co/test/apply", ["Full name"]],
        ["Workday", "example.myworkdayjobs.com/apply", ["Start month", "Start year", "I currently work here"]],
        ["Ashby", "jobs.ashbyhq.com/test/application", ["City"]],
    ] as const) {
        await replace('<iframe width="600" height="320" src="https://' + url + '"></iframe>');
        await panel.getByText(platform + " · " + url.split("/")[0], { exact: true }).waitFor();
        const scan = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(scan.kind === "fields" && scan.platform === platform);
        assert.deepEqual(
            scan.fields.map((f) => f.label),
            labels,
        );
        if (platform === "Lever") {
            continue;
        }
        const id = scan.fields.at(-1)!.id;
        const value = platform === "Workday" ? "Yes" : "Chicago";
        const testResult = await shell.evaluate(
            ({ id: testId, value: testValue }) =>
                window.assistant.run({ action: "fill", id: testId, value: testValue }),
            { id, value },
        );
        assert.equal(testResult.kind, "filled");
        const after = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(after.kind === "fields" && after.fields.length === labels.length - 1);
        if (platform === "Workday") {
            // Both inputs remount. Only the first replacement retains the write.
            for (const [index, testValue, expected] of [
                [0, "04", "filled"],
                [1, "2025", "error"],
            ] as const) {
                const receipt: { kind: string } = await shell.evaluate(
                    ({ id: testId, value: inputValue }) =>
                        window.assistant.run({ action: "fill", id: testId, value: inputValue }),
                    { id: after.fields[index]!.id, value: testValue },
                );
                assert.equal(receipt.kind, expected);
            }
        }
    }
    console.log("Verified Workday, Lever, Ashby and Greenhouse fixtures.");
    console.log(
        "Verified cross-origin form fill, PDF attachment, numbered navigation, protected submit, radio, combobox and rejected field recovery.",
    );
    await replace("<h2>Application submitted</h2>");
    await action("Applied").click();
    await replace('<input id="answer"><button>Sign out</button>');
    await action("Assistant").waitFor();
    await current('document.querySelector("#answer").value = "application draft"');
    await open("Career profile");
    const preferences = shell.locator(".cp-answers");
    await preferences.locator("summary").click();
    await preferences.getByText("Use new answer").click();
    await preferences.getByText("New answer confirmed.").waitFor();
    await preferences.getByText("Edit answer").click();
    assert.equal(await preferences.getByRole("textbox", { name: "Saved answer" }).inputValue(), "Three weeks");
    await preferences.getByRole("textbox", { name: "Saved answer" }).fill("Four weeks");
    await preferences.getByText("Save answer", { exact: true }).click();
    await preferences.getByText("Four weeks").waitFor();
    await preferences.getByText("Remove answer").click();
    await preferences.getByText("Confirm removal").click();
    await preferences.getByText("0 saved answers").waitFor();
    await open("Applications");
    const tracker = shell.locator(".at");
    const dialog = tracker.getByRole("dialog");
    await tracker.getByLabel("Search applications").fill("Classic");
    const rows = await shell.evaluate(() => window.assistant.track({ action: "list" }));
    const pdf = rows.records?.find((row) => row.resume);
    assert.ok(pdf);
    await tracker.getByLabel("Search applications").fill(pdf.resume);
    await tracker.locator("td button").click();
    await dialog.getByText("View saved PDF").click();
    await dialog.locator("canvas").first().waitFor();
    await dialog.getByRole("combobox", { name: "Status", exact: true }).selectOption("Interview");
    await dialog.getByLabel("Notes").fill("Recruiter call");
    await dialog.getByLabel("Follow up on").fill("2020-01-01");
    await dialog.getByText("Save changes").click();
    await dialog.getByText("Changes saved.").waitFor();
    await dialog.getByLabel("Close application").click();
    await tracker.getByText("1 follow-up due").click();
    await tracker.getByText("Board", { exact: true }).click();
    await tracker.locator("article select").selectOption("Offer");
    await tracker.getByText("Insights", { exact: true }).click();
    await tracker.getByText("Resume performance").waitFor();
    assert.equal(await tracker.locator("tbody td").nth(3).innerText(), "100%");
    assert.equal(await tracker.locator("tbody td").nth(5).innerText(), "100%");
    console.log("Verified application tracking, saved PDF, timeline, notes, reminders, board and resume outcomes.");
    if (storage) {
        assert.equal(defaults.applyOnOpen, true);
        const manual = { ...defaults, applyOnOpen: false };
        assert.ok(await shell.evaluate((prefs) => window.career.savePreferences(prefs), manual));
        await shell.evaluate(
            () => void window.browser.tab({ action: "new", url: "https://jobs.lever.co/example/cache/apply" }),
        );
        await panel.getByText("Cache Engineer", { exact: true }).waitFor();
        assert.equal(await current("document.querySelector('input').value"), "");
        // A required blank and a submit button are normal on an editable
        // application. Losing that evidence must invalidate the old plan.
        await replace(
            '<form data-qa="application-form"><input required aria-label="Full name">' +
                '<textarea aria-label="Why this role?"></textarea><button>Submit application</button></form>',
        );
        const scanToken = async () => {
            const form = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
            assert.ok(form.kind === "fields" && form.token);
            return form.token;
        };
        const plan = (token: string) =>
            shell.evaluate((id) => window.assistant.run({ action: "plan", job: true, token: id }), token);
        const token = await scanToken();
        assert.deepEqual(await plan(token), {
            kind: "plan",
            action: "fill_fields",
            prepare: true,
            answer: true,
            attach: false,
        });
        await current('document.querySelector("form").setAttribute("aria-busy","true")');
        assert.equal((await plan(token)).kind, "error");
        assert.equal((await plan(await scanToken())).luna?.requests, 1);
        await current(
            'document.querySelector("form").removeAttribute("aria-busy"); document.body.insertAdjacentHTML("afterbegin","<button>Sign in</button>")',
        );
        assert.equal((await plan(await scanToken())).luna?.requests, 1);
        await open("Close Cache application");
        await shell.evaluate(
            () => void window.browser.tab({ action: "new", url: "https://jobs.lever.co/example/cache" }),
        );
        const start = panel.getByRole("button", { name: "Fill and attach PDFs" });
        await start.waitFor();
        const text = await panel.getByLabel("Job description", { exact: true }).inputValue();
        assert.match(text, /Build services/);
        assert.match(text, /production Redis/);
        assert.doesNotMatch(text, /Private note|Do not send/);
        await start.press("Enter");
        await panel.getByText("Ready for review", { exact: true }).waitFor({ timeout: 15000 });
        await panel.getByText("Cover letter attached", { exact: true }).waitFor();
        assert.deepEqual(
            await current("Array.from(document.querySelectorAll('input'),e=>e.files?.[0]?.name || e.value)"),
            ["Chicago", "Resume.pdf", "Cover Letter.pdf"],
        );
        assert.equal(await current("document.title"), "Cache application");
        assert.deepEqual(await shell.evaluate(() => window.career.preferences()), manual);
        console.log("Verified a single job click, split job sections, two PDF receipts and manual final submission.");

        await open("Close Cache application");
        await panel.getByText("Cover letter attached", { exact: true }).waitFor({ state: "hidden" });
        assert.ok(await shell.evaluate((prefs) => window.career.savePreferences(prefs), defaults));
        await shell.evaluate(
            () => void window.browser.tab({ action: "new", url: "https://jobs.lever.co/example/platform" }),
        );
        await panel.getByText("Platform Engineer", { exact: true }).waitFor();
        await panel.getByText("Cover letter attached", { exact: true }).waitFor({ timeout: 15000 });
        await panel.getByText("Ready for review", { exact: true }).waitFor();
        assert.deepEqual(
            await current("Array.from(document.querySelectorAll('input'),e=>e.files?.[0]?.name || e.value)"),
            ["Chicago", "Resume.pdf", "Cover Letter.pdf", ""],
        );
        assert.equal(await current("document.title"), "Platform application");
        assert.equal(await current("document.querySelector('h2').textContent"), "Step 2 of 2");
        // A required third file and a custom acknowledgement must never disappear
        // behind a ready status. Locating the latter must not accept the terms.
        await current(`document.querySelector("form").insertAdjacentHTML("afterbegin",
            '<input type="file" aria-label="Transcript" required>' +
            '<div class="ashby-application-form-field-entry"><label class="ashby-application-form-question-title required">I acknowledge ' +
            'the terms '.repeat(60) + '</label><input id="terms" type="checkbox" style="opacity:0">' +
            '<label for="terms">Read terms</label></div>')`);
        await panel.getByText("2 required items").waitFor();
        await panel.getByText("Transcript", { exact: true }).waitFor();
        await panel.locator(".ga-card").filter({ hasText: "I acknowledge" }).getByText("Show on site").click();
        await panel.getByText("Field highlighted on the site.").waitFor();
        assert.equal(await current("document.querySelector('#terms').checked"), false);
        assert.equal(await current("document.querySelector('input[aria-label=Transcript]').files.length"), 0);
        await current("document.querySelector('#terms').parentElement.remove()");
        await panel.getByText("1 required item", { exact: true }).waitFor();
        await current("document.querySelector('input[aria-label=Transcript]').remove()");
        await panel.getByText("Ready for review", { exact: true }).waitFor();
        await shell.getByRole("button", { name: "Back", exact: true }).click();
        await panel.getByRole("button", { name: "Fill and attach PDFs" }).waitFor();
        assert.equal(await current("location.pathname"), "/example/platform");
        await open("Close Example - Platform Engineer");
        console.log(
            "Verified automatic job opening, filling, both PDFs, numbered navigation, manual submission and Back.",
        );
    }
    await checkJobSwitch(session);
}

async function checkJobSwitch({ shell, current, panel, replace, open }: Session) {
    const first = "https://session.example/form?jobId=A";
    const second = "https://session.example/form?jobId=B";
    const saved = await shell.evaluate(
        (url) =>
            window.assistant.track({
                action: "save",
                source: { url, title: "Job B", employer: "", location: "", description: "" },
            }),
        second,
    );
    assert.ok(saved.match && saved.match.status === "Saved");
    await shell.evaluate((url) => void window.browser.tab({ action: "new", url }), first);
    const start = panel.getByText("Start autofill", { exact: true });
    await start.click();
    await panel.getByText(/1 field filled/).waitFor();
    assert.equal(await current("document.querySelector('input').value"), "Chicago");
    await current(`history.pushState({}, "", "/form?jobId=B"); document.querySelector("input").value = ""`);
    await panel.getByText("History · Saved").waitFor();
    await start.waitFor();
    assert.equal(await current("document.querySelector('input').value"), "");
    await start.click();
    await panel.getByText(/1 field filled/).waitFor();
    await replace("<h2>Application submitted</h2>");
    await shell.waitForFunction(async (id) => {
        const result = await window.assistant.track({ action: "list" });
        return result.records?.some((row) => row.id === id && row.status === "Applied");
    }, saved.match.id);
    const history = await shell.evaluate(() => window.assistant.track({ action: "list" }));
    assert.equal(history.records?.find((row) => row.url === first)?.status, "Applying");
    assert.equal(history.records.filter((row) => row.url === second).length, 1);
    await open("Close Session jobs");
    console.log("Verified separate autofill starts and receipt tracking for same-site generic jobs.");
}
