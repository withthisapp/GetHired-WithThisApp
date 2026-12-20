/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Controls
 */

import { strict as assert } from "node:assert";
import { setTimeout as delay } from "node:timers/promises";
import type { Session } from "./smoke.ts";

// Exercise the real renderer bridge and isolated page world. The fixture intercepts
// this tab, so no query, selection or applicant data reaches a hiring site.
export async function checkControls({ app, shell, current, replace, open, panel, storage }: Session) {
    const address = "https://controls.example/form";
    await shell.evaluate((url) => void window.browser.tab({ action: "new", url }), address);
    await shell.waitForFunction(
        (url) =>
            document.querySelector<HTMLInputElement>(".address input")?.value === url &&
            document.querySelector('button[aria-label="Reload"]'),
        address,
    );
    await current('document.title = "Control playground"; window.submits = 0');
    const samples: string[] = [];
    let filled = 0;
    let rejected = 0;
    function expectOutcome(result: { kind: string }, expected: "filled" | "error") {
        assert.equal(result.kind, expected, JSON.stringify(result));
        if (expected === "filled") {
            filled++;
        } else {
            rejected++;
        }
    }
    async function check(name: string, run: () => Promise<void>) {
        const start = performance.now();
        try {
            await run();
            assert.equal(await current("window.submits"), 0);
        } catch (cause) {
            throw new Error("Control playground failed at " + name, { cause });
        }
        samples.push(name + " " + Math.round(performance.now() - start) + "ms");
    }

    const mount = (controls: string, portal = "") =>
        replace(`<form aria-label="Job application" onsubmit="window.submits++; return false">
            ${controls}<button type="submit">Submit application</button></form>${portal}`);
    async function scan() {
        const result = await shell.evaluate(() => window.assistant.run({ action: "scan" }));
        assert.ok(result.kind === "fields", JSON.stringify(result));
        return result;
    }
    async function field(label: string) {
        const { fields } = await scan();
        const found = fields.find((item) => item.label === label);
        assert.ok(found, "Missing " + label + " among " + JSON.stringify(fields));
        return found.id;
    }
    const write = (id: string, value: string) =>
        shell.evaluate((request) => window.assistant.run({ action: "fill", ...request }), { id, value });
    async function fill(id: string, value: string, expect: "filled" | "error" = "filled") {
        expectOutcome(await write(id, value), expect);
    }

    // Initial suggestions are neither exhaustive nor the response to this search.
    // A second list in a portal has the same label but belongs to a different field.
    const school = "Test University";
    async function search() {
        await mount(
            `<div><input id="school" role="combobox" required aria-label="School" name="school"
                aria-expanded="true" aria-controls="schools">
                <input type="hidden" name="schoolId"></div>`,
            `<div role="listbox"><div role="option" onclick="window.wrong++">${school}</div></div>
             <div role="listbox" id="schools"><div role="option">Popular University</div></div>`,
        );
        await current(`(() => {
            window.picks = window.wrong = 0;
            const input = document.querySelector('[name=school]');
            const menu = document.querySelector('#schools');
            input.oninput = () => {
                if (input.value) {
                    menu.setAttribute('aria-busy','true');
                    menu.replaceChildren();
                }
            };
            window.respond = (mode) => {
                const option = document.createElement('div');
                option.setAttribute('role','option');
                option.dataset.value = 'tu';
                option.textContent = 'Test University';
                option.onclick = () => {
                    window.picks++;
                    input.value = option.textContent;
                    input.setAttribute('aria-valuetext', option.textContent);
                    input.setAttribute('aria-expanded','false');
                    document.querySelector('[name=schoolId]').value = mode === 'mismatch' ? 'other' : option.dataset.value;
                    if (mode === 'remount') input.replaceWith(input.cloneNode(true));
                    menu.hidden = true;
                };
                menu.replaceChildren(option);
                menu.setAttribute('aria-busy','false');
            };
        })()`);
    }
    for (const [mode, bound, selected] of [
        ["select", "tu", true],
        ["cancel", "", false],
        ["edit", "", false],
        ["mismatch", "other", false],
        ["remount", "tu", true],
    ] as const) {
        await check("search " + mode, async () => {
            await search();
            const id = await field("School");
            const pending = write(id, school);
            // Release the remote response only after the page receives the search,
            // and after Stop or a user edit in the interruption cases.
            const query =
                'document.querySelector("#schools[aria-busy=true]") && document.querySelector("[name=school]").value';
            const deadline = performance.now() + 3000;
            while ((await current(query)) !== school && performance.now() < deadline) {
                await delay(20);
            }
            assert.equal(await current(query), school);
            if (mode === "select") {
                const inFlight = await scan();
                assert.equal(inFlight.requiredComplete, 0);
                assert.ok(inFlight.fields.some((item) => item.id === id && item.unverified));
            } else if (mode === "cancel") {
                await shell.evaluate(() => void window.assistant.cancel());
            } else if (mode === "edit") {
                await current(`document.querySelector("#school").value = "My own query";
                    document.querySelector("#school").dispatchEvent(new Event("input", {bubbles:true}))`);
            }
            await current("window.respond(" + JSON.stringify(mode) + ")");
            expectOutcome(await pending, selected ? "filled" : "error");
            assert.deepEqual(
                await current(`[window.wrong,window.picks,document.querySelector("[name=schoolId]").value]`),
                [0, bound ? 1 : 0, bound],
            );
            if (mode === "edit") {
                assert.equal(await current('document.querySelector("[name=school]").value'), "My own query");
            }
            assert.equal((await scan()).requiredComplete, selected ? 1 : 0);
        });
    }

    const trigger = `<button type="button" role="combobox" aria-label="Campus" aria-required="true"
        aria-expanded="true" aria-haspopup="listbox" aria-controls="campuses">Select one</button>`;
    const pick = `const box=document.querySelector('[role=combobox]');
        box.value=this.dataset.value; box.textContent=this.textContent;
        box.setAttribute('aria-expanded','false'); document.querySelector('#campuses').hidden=true;`;
    await check("standalone combobox", async () => {
        await mount(
            `<div role="combobox" tabindex="0" aria-controls="locations" aria-expanded="false"
                aria-label="Campus" aria-required="true" onclick="this.setAttribute('aria-expanded','true');
                    document.querySelector('#locations').hidden=false">Select one</div>`,
            `<div role="listbox" hidden id="locations"><div role="option"
                onclick="const box=document.querySelector('[role=combobox]');
                    box.setAttribute('aria-valuetext',this.textContent); box.setAttribute('aria-expanded','false');
                    this.parentElement.hidden=true">West</div></div>`,
        );
        await fill(await field("Campus"), "West");
        assert.equal(await current('document.querySelector("[role=combobox]").getAttribute("aria-valuetext")'), "West");
        assert.equal((await scan()).requiredComplete, 1);
    });
    await check("unowned portal", async () => {
        await mount(
            trigger.replace(' aria-controls="campuses"', ""),
            `<div role="listbox" id="other" onclick="this.dataset.clicked='yes'"><div role="option">West</div></div>`,
        );
        await fill(await field("Campus"), "West", "error");
        assert.equal(await current('document.querySelector("#other").dataset.clicked'), undefined);
    });
    await check("duplicate labels", async () => {
        await mount(
            trigger,
            `<div role="listbox" id="campuses" onclick="this.dataset.clicked='yes'">
            <div role="option" data-value="a">West</div><div role="option" data-value="b">West</div></div>`,
        );
        await fill(await field("Campus"), "West", "error");
        assert.equal(await current('document.querySelector("#campuses").dataset.clicked'), undefined);
    });
    await check("rollback", async () => {
        await mount(
            trigger,
            `<div role="listbox" id="campuses"><div role="option" data-value="w"
            onclick="${pick} requestAnimationFrame(() => { box.value=''; box.textContent='Select one';
                box.setAttribute('aria-invalid','true') })">West</div></div>`,
        );
        await fill(await field("Campus"), "West", "error");
        assert.equal(await current('document.querySelector("[role=combobox]").getAttribute("aria-invalid")'), "true");
        assert.equal((await scan()).requiredComplete, 0);
    });
    await check("virtual list", async () => {
        await mount(
            trigger,
            `<div role="listbox" id="campuses" style="height:40px;overflow:auto"
            onscroll="const option=this.querySelector('[role=option]'), end=this.scrollTop>=20;
                option.setAttribute('aria-posinset',end?'2':'1');
                option.dataset.value=end?'w':'e'; option.textContent=end?'West':'East'">
            <div style="height:80px"><div role="option" aria-posinset="1" aria-setsize="2"
                style="height:40px;position:sticky;top:0" data-value="e" onclick="${pick}">East</div></div></div>`,
        );
        await fill(await field("Campus"), "West");
        assert.equal(await current('document.querySelector("[role=combobox]").value'), "w");
        assert.equal((await scan()).requiredComplete, 1);
    });
    await check("tree", async () => {
        await mount(
            trigger.replace('haspopup="listbox"', 'haspopup="tree"'),
            `<div role="tree" id="campuses"><div role="treeitem" aria-expanded="false"
                onclick="this.setAttribute('aria-expanded','true');this.nextElementSibling.hidden=false">Region</div>
             <div role="group" hidden><div role="treeitem" data-value="w" onclick="${pick}">West</div></div></div>`,
        );
        await fill(await field("Campus"), "West");
        assert.equal(await current('document.querySelector("[role=combobox]").value'), "w");
    });
    await check("native multiple", async () => {
        await mount(`<select multiple aria-label="Tools"><option selected>SQL</option><option>Git</option></select>`);
        await fill(await field("Tools"), "Git");
        assert.deepEqual(await current('Array.from(document.querySelector("select").selectedOptions, o => o.value)'), [
            "SQL",
            "Git",
        ]);
    });
    await check("tokens", async () => {
        await mount(
            `<div class="token-input"><span class="token">SQL</span>
            <input role="combobox" aria-label="Skills" aria-expanded="true" aria-controls="skills"></div>`,
            `<div role="listbox" aria-multiselectable="true" id="skills">
            <div role="option" onclick="const token=document.createElement('span');
                token.className='token';token.textContent=this.textContent;
                document.querySelector('input').before(token);
                this.setAttribute('aria-selected','true')">Git</div></div>`,
        );
        await fill(await field("Skills"), "Git");
        assert.deepEqual(await current('Array.from(document.querySelectorAll(".token"), t => t.textContent)'), [
            "SQL",
            "Git",
        ]);
    });
    await check("cascade", async () => {
        await mount(`<select aria-label="Country" onchange="const state=this.nextElementSibling;
            state.replaceWith(state.cloneNode(true))"><option value=""></option><option>Canada</option></select>
            <select aria-label="State"><option value=""></option><option>Ontario</option></select>`);
        const stale = await field("State");
        await fill(await field("Country"), "Canada");
        await fill(stale, "Ontario", "error");
        assert.equal(await current('document.querySelector("[aria-label=State]").value'), "");
        await fill(await field("State"), "Ontario");
        assert.equal(await current('document.querySelector("[aria-label=State]").value'), "Ontario");
    });
    await check("date", async () => {
        await mount('<input type="date" aria-label="Start date" required>');
        const id = await field("Start date");
        await fill(id, "2023-02-29", "error");
        assert.equal(await current('document.querySelector("input").value'), "");
        await fill(await field("Start date"), "2024-02-29");
        assert.equal(await current('document.querySelector("input").value'), "2024-02-29");
    });
    await check("date format", async () => {
        await mount('<input aria-haspopup="dialog" aria-label="Graduation date" placeholder="DD/MM/YYYY">');
        await fill(await field("Graduation date"), "2024-02-29");
        assert.equal(await current('document.querySelector("input").value'), "29/02/2024");
    });
    await check("calendar dialog", async () => {
        await mount(
            `<button id="date" type="button" aria-label="Start date" aria-haspopup="dialog" aria-controls="calendar"
                aria-expanded="false" aria-required="true" onclick="this.setAttribute('aria-expanded','true');
                document.querySelector('#calendar').hidden=false">Select date</button>`,
            `<div role="dialog" id="calendar" hidden>
                <button type="button" data-date="2024-02-28" onclick="window.wrongDay=true">28</button>
                <button type="button" data-date="2024-02-29" onclick="const date=document.querySelector('#date');
                    date.value=this.dataset.date; date.textContent='February 29, 2024';
                    date.setAttribute('aria-expanded','false'); this.parentElement.hidden=true">29</button>
            </div>`,
        );
        await fill(await field("Start date"), "2024-02-29");
        assert.deepEqual(await current('[document.querySelector("#date").value, !!window.wrongDay]'), [
            "2024-02-29",
            false,
        ]);
        assert.equal((await scan()).requiredComplete, 1);
    });
    await check("radio cards", async () => {
        await mount(`<div role="radiogroup" aria-label="Shift" aria-required="true">
            <button type="button" role="radio" aria-checked="false" onclick="this.setAttribute('aria-checked','true')">Day</button>
            <button type="button" role="radio" aria-checked="false" onclick="this.setAttribute('aria-checked','true')">Night</button></div>`);
        await fill(await field("Shift"), "Night");
        assert.equal(await current('document.querySelector("[aria-checked=true]").textContent'), "Night");
        assert.equal((await scan()).requiredComplete, 1);
    });
    if (storage) {
        // A synthetic Decisions response may arrive after the selected row
        // was recycled. Exercise that race inside a real application batch.
        await app.evaluate(({ BrowserWindow }) => {
            const original = globalThis.fetch;
            Object.assign(globalThis, {
                restoreControls: () => {
                    globalThis.fetch = original;
                },
            });
            globalThis.fetch = async (_url, init) => {
                const raw = typeof init?.body === "string" ? init.body : "";
                const body = JSON.parse(raw);
                if (body.questions[0].name !== "recovery" || /Champaign|Illinois|Chicago|Urbana|Northwind/.test(raw)) {
                    throw new Error("Unexpected decision input");
                }
                const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
                const child = view.children.at(-1) as Electron.WebContentsView | undefined;
                const choice = await (child ?? view).webContents.executeJavaScript(`(() => {
                    const menu = document.querySelector('#review');
                    if (menu?.dataset.replace) menu.lastElementChild.dataset.value='unrelated';
                    return menu?.dataset.refine ? 'search_keyword' : 'select_option';
                })()`);
                return Response.json({ answers: [{ name: "recovery", type: "choice", choice, confidence: 0.99 }] });
            };
        });
        try {
            const settings = await shell.evaluate(() => window.aiSettings.read());
            if (settings.state === "empty") {
                const saved = await shell.evaluate(() =>
                    window.aiSettings.save({ apiKey: "synthetic-key-for-isolated-smoke" }),
                );
                assert.equal(saved.state, "configured");
            }
            async function adaptive(label: string, value: string, success: boolean, resolveOption?: true) {
                const id = await field(label);
                const result = await shell.evaluate(
                    (item) => window.assistant.run({ action: "batch", adaptive: true, values: [item] }),
                    { id, value, resolveOption },
                );
                assert.ok(result.kind === "progress", JSON.stringify(result));
                assert.equal(result.requests, 1, JSON.stringify(result));
                assert.equal(result.count, success ? 1 : 0, JSON.stringify(result));
                if (success) {
                    filled++;
                } else {
                    rejected++;
                }
            }
            for (const stale of [false, true]) {
                await check(stale ? "recycled choice" : "abbreviated university", async () => {
                    await mount(`<input aria-label="School" role="combobox" aria-expanded="true" aria-controls="review">
                        <div role="listbox" id="review" ${stale ? 'data-replace="yes"' : ""} onclick="this.dataset.clicked='yes'">
                        <div role="option">University of Illinois Chicago</div>
                        <div role="option" data-value="campus" onclick="const input=document.querySelector('input');
                            input.setAttribute('aria-expanded','false'); input.value=this.textContent; this.parentElement.hidden=true">University of Illinois at Urbana-Champaign</div></div>`);
                    await adaptive("School", "Univ of Illinois Urbana-Champaign", !stale);
                    assert.equal(
                        await current("document.querySelector('input').value"),
                        stale ? "" : "University of Illinois at Urbana-Champaign",
                    );
                    assert.equal(
                        await current("document.querySelector('#review').dataset.clicked"),
                        stale ? undefined : "yes",
                    );
                });
            }
            await check("refined search", async () => {
                await mount(`<input aria-label="Company" role="combobox" aria-expanded="true" aria-controls="review"
                    oninput="if(this.value==='Northwind') document.querySelector('[role=option]').textContent='Northwind Labs'">
                    <div role="listbox" id="review" data-refine="yes"><div role="option" onclick="const input=document.querySelector('input');
                        input.setAttribute('aria-expanded','false'); input.value=this.textContent; this.parentElement.hidden=true">Another employer</div></div>`);
                await adaptive("Company", "Northwind Labs", true);
                assert.equal(await current("document.querySelector('input').value"), "Northwind Labs");
            });
            await check("native degree", async () => {
                await mount(
                    '<select aria-label="Degree"><option value=""></option><option>Bachelor of Arts</option></select>',
                );
                await adaptive("Degree", "BA", true, true);
                assert.equal(await current("document.querySelector('select').value"), "Bachelor of Arts");
            });
        } finally {
            await app.evaluate(() => {
                const fixture = globalThis as typeof globalThis & { restoreControls?: () => void };
                fixture.restoreControls?.();
                delete fixture.restoreControls;
            });
        }
    }
    async function frameChoice(platform: string, url: string, label: string, value: string, selector: string) {
        await replace(`<iframe width="600" height="320" src="${url}"></iframe>`);
        await panel.getByText(platform + " · " + new URL(url).hostname, { exact: true }).waitFor();
        await fill(await field(label), value);
        const receipt = await app.evaluate(
            ({ BrowserWindow }, { source, query }) => {
                const view = BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1) as Electron.WebContentsView;
                const child = view.children.at(-1) as Electron.WebContentsView | undefined;
                const frame = (child ?? view).webContents.mainFrame.frames.find((item) => item.url === source);
                return frame?.executeJavaScript(
                    `Array.from(document.querySelectorAll(${JSON.stringify(query)}), node => [node.value || "", node.innerText])`,
                );
            },
            { source: url, query: selector },
        );
        assert.equal((await scan()).requiredComplete, 1);
        return receipt;
    }
    await check("Greenhouse keyboard", async () => {
        const receipt = await frameChoice(
            "Greenhouse",
            "https://boards.greenhouse.io/playground/campus",
            "Campus",
            "West",
            ".select__single-value",
        );
        assert.deepEqual(receipt, [["", "West"]]);
    });
    await check("Lever delayed suggestions", async () => {
        // The old suggestions remain mounted without a loading indicator until the response arrives.
        const receipt = await frameChoice(
            "Lever",
            "https://jobs.lever.co/playground/apply",
            "Location",
            "Chicago",
            "[name=selectedLocation]",
        );
        assert.deepEqual(receipt, [["chicago-il", ""]]);
    });
    await check("Workday source", async () => {
        const receipt = await frameChoice(
            "Workday",
            "https://example.myworkdayjobs.com/playground/source",
            "How did you hear about us?",
            "LinkedIn",
            "[name=source]",
        );
        assert.deepEqual(receipt, [["linkedin-23", "Job advertisement - LinkedIn"]]);
    });
    await open("Close Control playground");
    console.log(
        `Control playground passed ${samples.length} checks (${filled} verified fills, ${rejected} expected rejections). ${samples.join(", ")}`,
    );
}
