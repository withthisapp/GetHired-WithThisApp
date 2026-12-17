/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Forms
 */

import { strict as assert } from "node:assert";
import type { Session } from "./smoke.ts";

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
            globalThis.fetch = async url => {
                if (String(url).endsWith("/decisions")) {
                    return Response.json({ answers: [], usage: { input_tokens: 100, output_tokens: 0 } });
                }
                const item = { type: "function_call", id: "fc_job", call_id: "call_job", name: "analyze_job",
                    arguments: JSON.stringify({
                        title: "Engineer", requirements: [{ text: "Redis", required: true, sources: [], question: "" }], bullets: [],
                    }) };
                const response = { status: "completed", output: [item], usage: { input_tokens: 200, output_tokens: 50, total_tokens: 250 } };
                const events = [{ type: "response.output_item.done", output_index: 0, item }, { type: "response.completed", response }];
                return new Response(events.map(event => "data: " + JSON.stringify(event) + "\n\n").join(""),
                    { headers: { "Content-Type": "text/event-stream" } });
            };
        });
        const analysis = await shell.evaluate(() => window.assistant.run({ action: "analyze", text: "Redis" }));
        assert.equal(analysis.kind, "report");
    }
    const snapshot = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
    assert.ok(snapshot.kind === "fields");
    assert.equal(snapshot.fields.length, 1);
    const fieldId = snapshot.fields[0].id;
    await current('document.querySelector("#answer").replaceWith(document.querySelector("#answer").cloneNode())');
    const stale = await shell.evaluate(id => window.assistant.run({ action: "fill", id, value: "Stale" }), fieldId);
    assert.equal(stale.kind, "error");
    await shell.locator('[id="' + fieldId + '"]').waitFor({ state: "detached" });
    await city.fill("Chicago");
    assert.equal(await current('document.querySelector("#answer").value'), "");
    await panel.getByRole("button", { name: "Fill field" }).click();
    await panel.getByText("Field filled.", { exact: false }).waitFor();
    assert.equal(await current('document.querySelector("#answer").value'), "Chicago");
    if (storage) {
        const select = panel.getByLabel("Application package");
        await select.selectOption({ index: 1 });
        await panel.getByText("Selected job", { exact: false }).waitFor();
    }
    await assistant.click();
}

export async function checkApplication({ shell, current, panel, storage, action, replace, open }: Session) {
    await replace('<h2>My experience</h2><input aria-label="Employer"><button>Next</button>');
    if (storage) {
        await action("Review & fill").waitFor();
        await panel.getByText("Selected job", { exact: false }).waitFor();
    }
    await replace('<h1>Company</h1><h2 data-automation-id="jobPostingHeader">Engineer</h2>' +
        '<div id="job-details">Requirements: ' + 'Experience '.repeat(18) + '</div>' +
        '<div role="dialog"><h2>Apply for this job</h2><input aria-label="First name"><button>Submit application</button></div>');
    await action("Review & fill").waitFor();
    await panel.getByLabel("First name", { exact: true }).filter({ visible: true }).waitFor();
    const result = await shell.evaluate(() => window.assistant.run({ action: "detect" }));
    assert.ok(result.kind === "context" && result.posting?.title === "Engineer");
    if (storage) {
        // An inconclusive model decision must stay manual across panel remounts.
        await replace('<h2>Apply for this job</h2><input aria-label="Other information">');
        await panel.getByText("Match fields", { exact: true }).click();
        const manual = panel.getByText("Answer this directly on the site.");
        await manual.waitFor();
        await action("Review & fill").click();
        await action("Review & fill").press("Enter");
        await manual.waitFor();
    }
    const question = '<h2>Apply for this job</h2><input aria-label="Notice period"><input aria-label="Expected salary">';
    await replace(question);
    const notice = panel.getByLabel("Notice period", { exact: true });
    await notice.fill("Two weeks");
    const card = panel.locator(".ga-card").filter({ hasText: "Notice period" });
    await card.getByLabel("Remember this answer").selectOption("shared");
    await action("Review & fill").click();
    await action("Review & fill").press("Enter");
    assert.equal(await card.getByLabel("Remember this answer").inputValue(), "shared");
    assert.equal(await notice.inputValue(), "Two weeks");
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
    await panel.getByText(/Field filled\. Check/).waitFor();
    assert.equal((await shell.evaluate(() => window.career.answers()))?.length, 1);
    await replace('<h2>Application submitted</h2>');
    await action("Applied").click();
    await replace('<input id="answer"><button>Sign out</button>');
    await action("Assistant").waitFor();
    await current('document.querySelector("#answer").value = "application draft"');
    await open("Career profile");
    const preferences = shell.locator(".cp-answers");
    await preferences.locator("summary").click();
    await preferences.getByText("Edit answer").click();
    await preferences.getByRole("textbox", { name: "Saved answer" }).fill("Four weeks");
    await preferences.getByText("Save answer", { exact: true }).click();
    await preferences.getByText("Four weeks").waitFor();
    await preferences.getByText("Remove answer").click();
    await preferences.getByText("Confirm removal").click();
    await preferences.getByText("0 saved answers").waitFor();
}
