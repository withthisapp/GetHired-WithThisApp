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
    await usage.getByText("No AI requests recorded for this period.").waitFor();
    if (!reopen) {
        await key.fill(fixtureKey);
        await shell.getByRole("button", { name: "Use until quit", exact: true }).click();
        await shell.getByText("Session only", { exact: true }).waitFor();
        assert.deepEqual(await shell.evaluate(() => window.aiSettings.read()), { state: "session" });
        await assert.rejects(readFile(join(profile, "openai.enc")), { code: "ENOENT" });
        await shell.getByRole("button", { name: "Clear session key" }).click();
        await shell.getByText("No key saved", { exact: true }).waitFor();
    }
    if (!storage) {
        await shell.getByText("No key saved", { exact: true }).waitFor();
        await key.fill(fixtureKey);
        await shell.getByRole("button", { name: "Save key" }).click();
        await shell.getByText("Storage unavailable", { exact: true }).waitFor();
        await shell.getByRole("button", { name: "Use until quit", exact: true }).waitFor();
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

export async function checkProfile({ app, shell, open }: Session, reopen: boolean) {
    await open("Career profile");
    const preferences = shell.locator("summary").filter({ hasText: "Sol preferences" });
    await preferences.click();
    const order = shell.getByRole("combobox", { name: "Section order", exact: true });
    assert.equal(await order.inputValue(), reopen ? "fixed" : "auto");
    const autonomy = shell.getByRole("combobox", { name: "Autonomy", exact: true });
    const memory = shell.getByRole("combobox", { name: "Memory", exact: true });
    assert.equal(await autonomy.inputValue(), "apply");
    assert.equal(await memory.inputValue(), reopen ? "reuse" : "both");
    if (!reopen) {
        await autonomy.selectOption("prepare");
        const background = shell.getByLabel("Prepare jobs in background tabs");
        await background.check();
        await autonomy.selectOption("manual");
        assert.equal(await background.count(), 0);
        await autonomy.selectOption("apply");
        assert.equal(await background.isChecked(), false);
        await memory.selectOption("reuse");
        await shell.getByLabel("Resume length").selectOption("1");
        await order.selectOption({ label: "Fixed (Experience first)" });
        await shell.getByRole("button", { name: "Save preferences" }).click();
        await shell.getByText("Preferences saved.", { exact: true }).waitFor();
    }
    await preferences.click();
    const statement = "Designed a cache with a teammate.";
    const imported = "Built a queue.";
    if (!reopen) {
        const fields = { kind: "work", title: "Engineer", organization: "Example", start: "", end: "" };
        await shell.getByRole("button", { name: /^Work experience/ }).click();
        await shell.getByLabel("Job title").fill(fields.title);
        // Loading a sibling page for the first time must not remount either draft.
        await open("Resumes");
        const name = shell.getByLabel("Version name");
        assert.equal(await shell.getByRole("combobox", { name: "Page limit" }).inputValue(), "1");
        await shell.getByRole("button", { name: "Design", exact: true }).click();
        await shell.getByRole("combobox", { name: "Paper", exact: true }).selectOption("A4");
        await shell.getByRole("button", { name: "Use this template and paper by default" }).click();
        await shell.getByText("Default template and paper saved.").waitFor();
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
        const save = shell.getByRole("button", { name: "Save version", exact: true });
        const picker = shell.getByRole("combobox", { name: "Saved version", exact: true });
        await save.click();
        await name.fill("Current resume");
        await save.click();
        await picker.getByText("Current resume · v2").waitFor({ state: "attached" });
        await picker.selectOption({ label: "Unsaved resume · v1" });
        await shell.getByText(/Unsaved draft from v1.*v2/).waitFor();
        assert.equal(await name.inputValue(), "Unsaved resume");
        assert.match(await picker.inputValue(), /:1$/);
        const remove = shell.locator(".rv-actions").getByRole("button", { name: "Delete resume" });
        const dialog = shell.getByRole("dialog", { name: /Delete this resume and all [23] revisions/ });
        await remove.press("Enter");
        await dialog.getByText("Delete this resume and all 2 revisions?").waitFor();
        await dialog.getByText("Current resume", { exact: true }).waitFor();
        assert.ok(
            await dialog.getByRole("button", { name: "Keep resume" }).evaluate((b) => b === document.activeElement),
        );
        await shell.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.ok(await remove.evaluate((b) => b === document.activeElement));
        assert.equal(await name.inputValue(), "Unsaved resume");
        await save.click();
        await picker.getByText("Unsaved resume · v3").waitFor({ state: "attached" });
        await remove.click();
        await dialog.getByText("Delete this resume and all 3 revisions?").waitFor();
        await dialog.getByRole("button", { name: "Delete resume" }).click();
        await shell.getByText("Resume deleted.").waitFor();
        assert.ok(await picker.evaluate((element) => element === document.activeElement));
        assert.equal(await picker.locator("option").count(), 1);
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
        await shell.getByRole("button", { name: "Import resume" }).click();
        const quote = fields.title + " | " + fields.organization;
        const text = quote + "\n- " + imported;
        await shell
            .locator("input[type=file]")
            .setInputFiles({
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
        await shell.getByRole("button", { name: "Review locally" }).click();
        await shell.getByRole("button", { name: "Review later" }).click();
        await shell.getByRole("button", { name: "Review import" }).waitFor();
    } else {
        const prefs = await shell.evaluate(() => window.career.preferences());
        assert.equal(prefs.documents.pages, 1);
        assert.equal(prefs.design.paper, "A4");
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

export async function checkChat({ shell }: Session) {
    const link = shell.getByLabel("Open a link or ask Profile Agent");
    await link.fill("https:/broken?token=private-link");
    await link.press("Enter");
    await shell.getByText("Check the HTTPS link or remove it from your message.").waitFor();
}
