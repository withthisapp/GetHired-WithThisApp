/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Controls
 */

import type { AddRow, Field, HistoryKind, privacy } from "@get-hired/career-application";
import type { classifyPage } from "./context.ts";
import type { Operation } from "./page.ts";

// Serialized into the isolated world. Keep DOM references, user edits and
// upload bytes out of the observer snapshot.
export async function inspectControls(operation: Operation, context: ReturnType<typeof classifyPage>, normalize: (value: string) => string, posting?: string, protect?: typeof privacy) {
    const { area, platform } = context;
    const applying = context.kind === "application" || context.kind === "step";
    const visible = (node: Element) => !node.closest("[inert],[hidden],[aria-hidden=true]") &&
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && node.getClientRects().length > 0;
    const headings = () => Array.from(document.querySelectorAll<HTMLElement>(
        '[aria-current=step],[data-automation-id="progressBarActiveStep"],h1,h2,h3,[role=heading]'))
        .filter(visible).map(node => node.innerText.trim());
    const titles = headings();
    const errorTitle = (title: string) => /^error$/i.test(title);
    const siteError = titles.some(errorTitle);
    const heading = titles.join(" ").slice(0, 500);
    // An upload error can add a heading without advancing the application.
    // Keep full headings in write identities but do not restart autofill.
    const step = JSON.stringify([location.href, titles.filter(title => !errorTitle(title)).join(" ").slice(0, 500)]);
    const identityStep = JSON.stringify([location.href, heading]);
    type Edit = { field: Field; value: string; url: string; fingerprint: string };
    const world = globalThis as typeof globalThis & {
        rejected?: WeakSet<Element>;
        fieldIds?: WeakMap<Element, { id: string; fingerprint: string }>;
        fieldPosting?: string;
        answerChanges?: Map<string, unknown>;
        watchedAnswers?: WeakMap<Element, AbortController>;
        listening?: boolean;
        changed?: Map<Element, Edit>;
        watch?: WeakMap<Element, { fingerprint: string; id: string; read: () => Edit | undefined }>;
    };
    if (world.fieldPosting !== posting) {
        world.fieldPosting = posting;
        world.rejected = new WeakSet();
        world.fieldIds = world.watch = undefined;
        world.changed?.clear();
    }
    if (operation.action === "scan" && operation.learn && applying && !world.listening) {
        world.changed = new Map();
        world.listening = true;
        function record(event: Event) {
            const target = event.target;
            if (!event.isTrusted || !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement ||
                target instanceof HTMLTextAreaElement)) return;
            // A scripted radio click also generates a trusted change. Only the
            // click itself distinguishes it from a user's choice.
            if ((target.type === "radio") !== (event.type === "click")) return;
            const changed = world.changed;
            if (!changed) return;
            changed.delete(target);
            const edit = world.watch?.get(target)?.read();
            if (edit && changed.size < 100) changed.set(target, edit);
        }
        document.addEventListener("change", record, true);
        document.addEventListener("click", record, true);
    }
    const learning = operation.action === "scan" && operation.learn && applying;
    const prior = world.watch;
    const learned: { field: Field; value: string }[] = [];
    if (operation.action === "scan" && operation.learn !== undefined) {
        world.watch = learning ? new WeakMap() : undefined;
        // A site can remove the whole step synchronously in its change handler.
        // Keep only edits verified before removal in the same document and posting.
        if (learning) for (const [node, edit] of world.changed ?? []) {
            if (!node.isConnected && edit.url === location.href) learned.push({ field: edit.field, value: edit.value });
        }
        if (!learning) world.changed?.clear();
    }
    const ids = world.fieldIds ??= new WeakMap();
    function identify(element: Element, fingerprint: string) {
        fingerprint = identityStep + fingerprint;
        let identity = ids.get(element);
        if (identity?.fingerprint !== fingerprint) {
            identity = { id: crypto.randomUUID(), fingerprint };
            ids.set(element, identity);
        }
        return identity.id;
    }
    function classify(value: string): HistoryKind | undefined {
        const text = value.toLowerCase().replace(/[-_]/g, " ");
        if (/education|academic history|school history|教育经历/.test(text)) return "education";
        if (/projects?|项目经历/.test(text)) return "project";
        if (/work ?(experience|history)|employment|professional experience|工作经历/.test(text)) return "work";
    }
    function sectionOf(element: Element) {
        let parent = element.parentElement;
        while (parent && parent !== document.body) {
            const title = Array.from(parent.children).filter(e => e.matches("legend,h2,h3,h4,[role=heading]") &&
                !!(e.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1)?.textContent;
            const kind = classify([parent.getAttribute("data-automation-id"), parent.getAttribute("aria-label"),
                parent.id, parent.className, title].join(" "));
            if (kind) return kind;
            if (parent.matches("form,main")) break;
            parent = parent.parentElement;
        }
    }
    const rejected = world.rejected ??= new WeakSet();
    let completed = 0, requiredComplete = 0;
    function count(required: boolean) {
        completed++;
        if (required) requiredComplete++;
    }
    const referrer = document.referrer ? new URL(document.referrer).hostname : "";
    const source = /(^|\.)linkedin\.com$/.test(referrer) ? "LinkedIn" : /(^|\.)indeed\.com$/.test(referrer) ? "Indeed" :
        /(^|\.)github\.com$/.test(referrer) ? "GitHub" : undefined;
    const wrapperSelector = '[data-automation-id^="formField"],.application-question,.ashby-application-form-field-entry,.field,fieldset';
    const titleSelector = '.application-label,.ashby-application-form-question-title,legend,[data-automation-id="formLabel"]';
    const clean = (label: string) => label.replace(/\s+/g, " ").replace(/\s*(?:No location found.*|Loading\.{3})$/i, "")
        .replace(/\s+(?:Select One|Select an option)( Required)?$/i, "").replace(/\s*[*＊✱]+\s*$/, "").trim();
    function metadata(node: Element, label: string) {
        const wrap = node.closest(wrapperSelector);
        const title = wrap?.querySelector<HTMLElement>(titleSelector);
        const required = node.matches(":required,[aria-required=true]") ||
            /[✱＊*]| Required$/i.test(label + " " + (title?.innerText ?? "") + " " + (node.getAttribute("aria-label") ?? "").trim()) ||
            !!title?.matches('[class*="_required_"],.required') || !!wrap?.querySelector('.required-indicator,[aria-label=Required]');
        const description = (node.getAttribute("aria-describedby") ?? "").split(/\s+/)
            .map(id => document.getElementById(id)?.innerText).join(" ").trim() ||
            wrap?.querySelector<HTMLElement>(".field-description,.application-description,.ashby-application-form-question-description")?.innerText;
        const legend = node.closest("fieldset")?.querySelector<HTMLElement>("legend")?.innerText;
        return { required, help: description?.replace(/\s+/g, " ").slice(0, 400) || undefined,
            group: legend && clean(legend) !== clean(label) ? clean(legend).slice(0, 100) : undefined };
    }
    const groups = { work: new Set<Element>(), project: new Set<Element>(), education: new Set<Element>() };
    const counts = new Map<string, number>();
    const totals = { work: 0, education: 0, project: 0 };
    const fields: Field[] = [];
    const files: { element: HTMLInputElement; label: string; required: boolean }[] = [];
    type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement;
    function labelOf(node: Control) {
        const labelled = (node.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.innerText).join(" ").trim();
        const copy = node.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        copy?.querySelectorAll("select,textarea,input,script,style,button").forEach(n => n.remove());
        const wrapper = node.closest(wrapperSelector);
        const title = wrapper?.querySelector<HTMLElement>(".application-label,.ashby-application-form-question-title")?.innerText;
        return (title || labelled || node.getAttribute("aria-label") || copy?.textContent?.trim() ||
            wrapper?.querySelector<HTMLElement>('label,[data-automation-id="formLabel"]')?.innerText ||
            node.getAttribute("placeholder") || node.name).replace(/\s+/g, " ").trim();
    }
    function notify(element: Element) {
        ids.delete(element);
        element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function available(node: Element) {
        return visible(node) && !node.matches(":disabled,[readonly],[aria-disabled=true]") &&
            !node.closest('a,[role=link],[formaction],button:not([type=button]),input[type=submit],input[type=image],input[type=reset]');
    }
    function selected(element: Control) {
        const container = element.closest(".select__control,[class*='-control'],[data-automation-id=multiselectInputContainer]") ??
            element.parentElement?.parentElement;
        const chip = container?.querySelector<HTMLElement>('.select__single-value,[class*="singleValue"],[class*="multiValue"],[data-automation-id=selectedItem]');
        return chip?.innerText || element.getAttribute("aria-valuetext") ||
            (element instanceof HTMLButtonElement && !/^(select|choose|please select|search|select one|select an option)?[.… ]*$/i.test(element.innerText.trim()) ?
                element.innerText : "");
    }
    function workdaySource(element: Control) {
        return platform === "Workday" && element.matches('button[type=button][name=source][aria-haspopup=listbox]');
    }
    function menuItems(element: Control) {
        const list = document.getElementById(element.getAttribute("aria-controls") || element.getAttribute("aria-owns") || "");
        if (workdaySource(element) && (!list?.matches('[role=listbox]') || element.getAttribute("aria-expanded") !== "true")) return [];
        const scope = list ?? (platform === "Lever" && element.name === "location" ? element.parentElement?.querySelector(".dropdown-results") : null) ?? element.parentElement?.querySelector('[role=listbox]') ??
            element.closest('.select__container,.select__control,.location-input,[data-automation-id^=formField],.ashby-application-form-field-entry')
                ?.parentElement?.querySelector('[role=listbox],.select__menu,.location-results') ??
            (element.getAttribute("aria-expanded") === "true" && document.querySelectorAll('[role=listbox]').length === 1 ?
                document.querySelector('[role=listbox]') : null);
        if (!scope) return [];
        return Array.from(scope.querySelectorAll<HTMLElement>('[role=option],.dropdown-results > *,.select__option,[data-automation-id=promptOption],.location-result')).filter(node =>
            available(node) && !node.matches("input,label") && (!node.closest("label") || platform === "Lever" && node.matches(".dropdown-location") && node.closest("label") === element.closest("label")) &&
            !node.querySelector("a,button,input,label,[formaction]"));
    }
    function inputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
        const proto = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    }
    const wait = (time: number) => new Promise(resolve => setTimeout(resolve, time));
    async function verify(element: Element, accepted: () => boolean, delay = 75) {
        if (delay) await wait(delay);
        const ok = element.isConnected && area.contains(element) && accepted() && !element.matches(':invalid,[aria-invalid=true]');
        if (!ok) {
            rejected.add(element);
            element.addEventListener("input", () => rejected.delete(element), { once: true });
        } else rejected.delete(element);
        return ok;
    }
    async function choose(element: Control, value: string, label: string) {
        const originalURL = location.href;
        const place = /^(location( \(city\))?|current location|country|state|country phone code|state or province)$/i.test(label);
        const key = (s: string) => place ? normalize(s) : s.trim().toLowerCase();
        const target = key(value);
        const city = /^(?:location(?: \(city\))?|current location)$/i.test(label);
        const lever = city && platform === "Lever" && element.name === "location";
        const bound = () => element.parentElement?.querySelector<HTMLInputElement>("input[type=hidden][name=selectedLocation]")?.value;
        if (lever && bound()) return false;
        const equivalent = (s: string) => key(s) === target || city && target.endsWith(",us") &&
            target.split(",").length === 3 && key(s) + ",us" === target;
        const search = place && value.includes(",") ? value.split(",")[0].trim() : value;
        const identity = ids.get(element);
        const valid = () => element.isConnected && available(element) && ids.get(element) === identity &&
            location.href === originalURL && world.fieldPosting === posting && area.contains(element);
        let typed = false;
        if (element.getAttribute("aria-expanded") !== "true") {
            element.focus({ preventScroll: true });
            if (!menuItems(element).length) element.click();
            if (element instanceof HTMLInputElement && !menuItems(element).length)
                element.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
        }
        for (let i = 0; i < (city ? 60 : 24); i++) {
            if (typed && element.matches(":disabled,[aria-disabled=true]") && element.isConnected &&
                ids.get(element) === identity && location.href === originalURL && area.contains(element)) {
                await wait(80);
                continue;
            }
            if (!valid() || element instanceof HTMLInputElement && element.value !== (typed ? search : "")) break;
            const options = menuItems(element).filter(item => equivalent(item.innerText));
            if (options.length > 1) break;
            if (options.length === 1) {
                const text = options[0].innerText;
                const sourceId = workdaySource(element) && options[0].dataset.value;
                if (workdaySource(element) && !sourceId) break;
                const flag = options[0].querySelector(".iti__flag")?.classList;
                const country = flag && Array.from(flag).find(c => /^iti__[a-z]{2}$/.test(c));
                const dial = text.match(/\+\d+$/)?.[0];
                // Require the option handler to commit the value. The search
                // text alone cannot prove a selection, even for exact matches.
                if (typed && search === value && element instanceof HTMLInputElement)
                    inputValue(element, "");
                if (lever) options[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
                if (options[0].isConnected && (!lever || !bound())) options[0].click();
                await wait(city ? 260 : 100);
                const ok = await verify(element, () => sourceId ?
                    location.href === originalURL && element.value === sourceId && key(selected(element)) === target :
                    city ? (!lever || !!bound()) &&
                    (equivalent(selected(element)) || equivalent(element.value) && element.getAttribute("aria-expanded") !== "true") :
                    key(selected(element)) === target ||
                    !!country && !!dial && selected(element).trim() === dial &&
                    !!element.closest(".select__control")?.querySelector(".select__single-value ." + country) ||
                    key(element.value) === target ||
                    options[0].isConnected && options[0].matches('[aria-selected=true]') && key(text) === target);
                if (ok) { ids.delete(element); return true; }
                break;
            }
            if (i === 3 && element instanceof HTMLInputElement && !element.value && (city || !menuItems(element).length)) {
                if (lever) {
                    for (const [n, key] of [...search].entries()) {
                        if (!valid() || element.value !== [...search].slice(0, n).join("")) break;
                        const init = { bubbles: true, key, keyCode: key.toUpperCase().charCodeAt(0) };
                        element.dispatchEvent(new KeyboardEvent("keydown", init));
                        inputValue(element, element.value + key);
                        element.dispatchEvent(new InputEvent("input", { bubbles: true, data: key, inputType: "insertText" }));
                        element.dispatchEvent(new KeyboardEvent("keyup", init));
                        await wait(24);
                    }
                } else {
                    inputValue(element, search);
                    element.dispatchEvent(new InputEvent("input", { bubbles: true, data: search, inputType: "insertText" }));
                }
                typed = true;
            }
            await wait(80);
        }
        // A pending lookup can temporarily disable the input. Remove only
        // this search, never a replacement control or an applicant's edit.
        if (typed && element.isConnected && area.contains(element) && location.href === originalURL &&
            element instanceof HTMLInputElement && element.value === search && !selected(element)) {
            inputValue(element, "");
            element.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (element.isConnected && area.contains(element) && location.href === originalURL) {
            element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
            element.blur();
            rejected.add(element);
            element.addEventListener("input", () => rejected.delete(element), { once: true });
        }
        return false;
    }
    const controls = Array.from(area.querySelectorAll<Control>('input,textarea,select,button[type=button][aria-haspopup=listbox],button[type=button][role=combobox]'));
    const handled = new Set<Element>();
    // Ashby puts voluntary disclosures in a sibling form container.
    // Only these named radio groups with exact labels support explicit disclosure rules.
    if (platform === "Ashby" && applying) {
        for (const group of document.querySelectorAll<HTMLElement>(".ashby-application-form-container fieldset")) {
            if (area.contains(group) || !visible(group) || !group.querySelector('input[type=radio]')) continue;
            const raw = group.querySelector<HTMLElement>(".ashby-application-form-question-title")?.innerText ?? "";
            if (!/^(gender|race|ethnicity|veteran status|disability status)$/i.test(clean(raw))) continue;
            const meta = metadata(group, raw);
            if (group.querySelector(":checked")) { count(meta.required); continue; }
            const radios = Array.from(group.querySelectorAll<HTMLInputElement>('input[type=radio]'));
            const options = radios.map(r => {
                const text = (r.labels?.[0]?.innerText || r.getAttribute("aria-label") || "").trim();
                return { text, value: text };
            });
            const sibling = group.closest(".ashby-survey-form-container");
            const siteOnly = radios.length < 2 || !sibling || !area.matches(".ashby-application-form-container") ||
                sibling.parentElement !== area.parentElement || area.parentElement?.querySelectorAll(":scope > .ashby-application-form-container").length !== 1 ||
                radios.some((r, i) => !r.name || r.name !== radios[0].name || !r.labels?.[0] || !available(r.labels[0]) ||
                    !group.contains(r.labels[0]) || r.matches(":disabled,[aria-disabled=true]") ||
                    !r.matches(".ashby-application-form-input-radio-group-option-radio") ||
                    !options[i].text || options[i].text.length > 180 || r.form?.querySelector("input[type=password]"));
            const id = identify(group, JSON.stringify([raw, meta, options, siteOnly]));
            if (operation.action === "fill" && id === operation.id && !siteOnly) {
                const match = radios.filter((_, i) => options[i].text === operation.value);
                if (match.length !== 1) return false;
                match[0].click();
                await wait(120);
                return group.isConnected && visible(group) && match[0].isConnected && match[0].checked;
            }
            if (fields.length < 100) fields.push({ id, label: clean(raw), ...meta, kind: "select",
                siteOnly, options, autocomplete: "" });
        }
    }
    // Some providers render Yes/No as submit buttons with a hidden checkbox.
    // Show the question, but only activate explicit non-submit choices.
    for (const group of area.querySelectorAll<HTMLElement>(
        '.ashby-application-form-input-yesno,[role=radiogroup],.ashby-application-form-field-entry,fieldset,[role=group]')) {
        if (!visible(group) || handled.has(group) || group.closest("form")?.querySelector('input[type=password]')) continue;
        const choices = Array.from(group.querySelectorAll<HTMLElement>('button,[role=radio]:not(input)')).filter(visible);
        const yesNo = choices.length === 2 && ["yes", "no"].every(v => choices.some(b => b.innerText.trim().toLowerCase() === v));
        if (!yesNo && !(choices.length >= 2 && choices.every(b => b.matches("[role=radio]")))) continue;
        if (choices.some(b => handled.has(b))) continue;
        const wrap = group.closest(wrapperSelector) ?? group;
        const raw = group.getAttribute("aria-label") || wrap.querySelector<HTMLElement>(titleSelector)?.innerText;
        if (!raw || raw.length > 500) continue;
        const label = clean(raw);
        const meta = metadata(group, raw);
        const options = choices.map(b => ({ text: b.innerText.trim(), value: b.innerText.trim() }));
        const active = (b: Element) => b.matches('[aria-checked=true],[aria-pressed=true],[data-state=checked],[class*="_selected_"]');
        choices.forEach(b => handled.add(b));
        group.querySelectorAll('input[type=checkbox],input[type=radio]').forEach(b => handled.add(b));
        if (choices.some(active) || group.querySelector("input:checked")) { count(meta.required); continue; }
        // Ashby uses untyped buttons outside any form. A form owner, link,
        // submit override or missing state signal always disqualifies them.
        const ashby = platform === "Ashby" && yesNo && choices.every(b => b instanceof HTMLButtonElement &&
            b.matches(".ashby-application-form-input-yesno-option[aria-pressed=false]:not([type]):not(:disabled)") &&
            !b.form && !b.closest("form,a,[form],[formaction],[aria-disabled=true],[role=link]") &&
            !b.children.length && b.dataset.option === b.innerText.trim().toLowerCase());
        const siteOnly = !ashby && choices.some(b => !available(b) || b.matches('button:not([type=button]),[form]') ||
            !!b.querySelector("button,a,input,[formaction]") || !b.matches('[aria-checked],[aria-pressed],[data-state]'));
        const id = identify(group, JSON.stringify([label, options, meta, siteOnly]));
        if (operation.action === "fill" && id === operation.id) {
            const match = choices.filter(b => b.innerText.trim() === operation.value);
            if (siteOnly || match.length !== 1) return false;
            match[0].click();
            return verify(group, () => active(match[0]) && choices.filter(active).length === 1);
        }
        if (fields.length < 100) fields.push({ id, label, kind: "select", autocomplete: "", options, ...meta,
            siteOnly, unverified: rejected.has(group) });
    }
    for (const element of controls) {
        if (handled.has(element)) continue;
        const greenMenu = platform === "Greenhouse" && element.matches('.select__input[role=combobox]');
        if (greenMenu && visible(element.closest(".select__control") ?? element) && selected(element) &&
            !element.matches("[aria-invalid=true]") && !rejected.has(element)) {
            count(metadata(element, labelOf(element)).required);
            continue;
        }
        if ((rejected.has(element) || greenMenu && element.matches('[aria-invalid=true]')) &&
            element.matches(":disabled,[aria-disabled=true]") && visible(element.closest(".select__container") ?? element)) {
            const raw = labelOf(element);
            if (fields.length < 100) fields.push({ id: identify(element, "disabled" + raw), label: clean(raw), ...metadata(element, raw),
                kind: "select", siteOnly: true, unverified: true, options: [], autocomplete: "" });
            continue;
        }
        if (element.matches('[data-automation-id="beecatcher"]') || element.form?.querySelector('input[type="password"]') ||
            element.matches(":disabled,[aria-disabled=true]")) continue;
        const raw = labelOf(element);
        const meta = metadata(element, raw);
        let label = clean(raw);
        if (element instanceof HTMLInputElement && element.type === "file") {
            if (element.id === "cover_letter") label = "Cover Letter";
            const upload = element.closest(".file-upload__wrapper")?.parentElement;
            if (upload?.innerText.split("\n")[0]?.includes("*")) meta.required = true;
            const hint = [label, element.name, element.id, element.getAttribute("data-automation-id")].join(" ");
            const wrapper = element.closest('[data-automation-id="resumeUpload"],.resume-upload,[data-qa="resume-upload"]');
            if (applying && (visible(element) || Array.from(element.labels ?? []).some(visible) || wrapper && visible(wrapper)) &&
                !element.closest('[hidden],[inert],[aria-hidden=true]') && !element.multiple &&
                (/resume|résumé|\bcv\b|简历/i.test(hint) || wrapper) && !/cover|letter|photo|portfolio/i.test(hint) &&
                (!element.accept || /pdf|\*\/\*/i.test(element.accept))) files.push({ element, label: hint, required: meta.required });
            else if (applying && visible(element.closest(".ashby-application-form-field-entry,.field") ?? element) &&
                /cover letter|portfolio/i.test(label) && fields.length < 100) {
                if (element.files?.length && (siteError || element.matches('[aria-invalid=true]'))) {
                    fields.push({ id: identify(element, "unverifiedFile"), label, ...meta, kind: "file", unverified: true,
                        siteOnly: true, autocomplete: "", options: [] });
                } else if (element.files?.length) count(meta.required);
                else {
                    const letter = /^cover letter$/i.test(label) && !element.multiple && !wrapper &&
                        !element.closest("[hidden],[inert],[aria-hidden=true]") && !/resume|résumé|\bcv\b|photo|portfolio/i.test(hint) &&
                        (!element.accept || /pdf|\*\/\*/i.test(element.accept));
                    const id = identify(element, JSON.stringify(["attachment", hint, element.accept, letter]));
                    if (letter && operation.action === "upload" && operation.letter && operation.id === id)
                        return attach(element, operation.pdf, "Cover Letter.pdf");
                    fields.push({ id, label, ...meta, letter, kind: "file", autocomplete: "", options: [], siteOnly: true });
                }
            }
            continue;
        }
        const select = element instanceof HTMLSelectElement;
        const custom = platform === "Lever" && element.name === "location" || element.matches('input:is([type=text],[type=search],:not([type]))[role=combobox],button[type=button]:is([role=combobox],[aria-haspopup=listbox])');
        const toggle = element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type);
        const kind = select || custom || toggle ? "select" : element.type;
        const hiddenRadio = toggle && element.type === "radio" && !available(element) && Array.from(element.labels ?? []).some(visible);
        if (!["text","email","tel","url","textarea","select","month","number","date"].includes(kind) ||
            !hiddenRadio && (!available(element) || element.clientWidth < (custom ? 1 : 8) || element.clientHeight < 8) ||
            (select && element.multiple)) continue;
        const auto = ("autocomplete" in element ? element.autocomplete : "").split(" ").at(-1) ?? "";
        if (/password|one-time-code|^cc-|username|webauthn/.test(auto)) continue;
        const radios = toggle && element.type === "radio" && element.name ?
            controls.filter((node): node is HTMLInputElement => node instanceof HTMLInputElement && node.type === "radio" &&
                node.name === element.name && node.form === element.form) : [];
        if (toggle && element.type === "radio") {
            if (radios[0] !== element || radios.length < 2) continue;
            const group = element.closest('fieldset,[role=radiogroup],.application-question,.ashby-application-form-field-entry');
            const raw = group?.getAttribute("aria-label") || group?.querySelector<HTMLElement>(titleSelector)?.innerText || "";
            label = clean(raw);
            meta.required ||= radios.some(r => r.required) || /[*✱]/.test(raw);
        }
        const section = classify(element.name) ?? sectionOf(element);
        if (!section && kind === "month") continue;
        const hint = [element.name, element.id, element.getAttribute("placeholder"), element.getAttribute("data-automation-id"),
            ...radios.map(labelOf)].join(" ").slice(0, 500);
        if (section && /month|year/i.test(label + hint)) {
            const group = element.closest('[data-automation-id^=formField],fieldset,[role=group]');
            const period = [label, hint, group?.getAttribute("data-automation-id"), group?.querySelector("legend,label")?.textContent].join(" ");
            const side = /start|from/i.test(period) ? "Start" : /end|graduation|\bto\b/i.test(period) ? "End" : "";
            if (side && !/mm\s*\/\s*yyyy/i.test(hint) && !/date$/i.test(label)) label = side + (/month/i.test(label + hint) ? " month" : " year");
        }
        if (!label || label.length > 500) continue;
        const radioText = (node: HTMLInputElement) => clean(node.labels?.[0]?.innerText || node.getAttribute("aria-label") || node.value);
        const options = select ? Array.from(element.options).filter(o => o.value && !o.matches(":disabled") && !o.hidden)
            .slice(0, 400).map(o => ({ text: o.label.trim().slice(0, 160), value: o.value.slice(0, 160) })) :
            radios.length ? radios.map(node => ({ text: radioText(node), value: node.value })) :
            toggle ? [{ text: "Yes", value: "Yes" }] :
            custom ? menuItems(element).slice(0, 100).map(o => ({ text: o.innerText.trim(), value: o.innerText.trim() })) : [];
        const limit = "maxLength" in element && element.maxLength >= 0 ? element.maxLength : undefined;
        // Include occupied controls in row numbering, without returning their values.
        let row: number | undefined;
        if (section) {
            const key = section + ":" + label.toLowerCase().replace(/[\d*#]/g, "").trim();
            const group = element.closest('[data-history-row],[data-automation-id^="workExperience-"],' +
                '[data-automation-id^="education-"],.experience-row,.education-row,.project-row') ?? element.closest("fieldset");
            if (group && group.querySelectorAll("input,textarea,select").length > 1) groups[section].add(group);
            const index = group ? [...groups[section]].indexOf(group) : -1;
            row = Math.max(counts.get(key) ?? 0, index);
            counts.set(key, row + 1);
            totals[section] = Math.max(totals[section], row + 1);
        }
        const checked = radios.find(node => node.checked);
        const occupied = toggle ? !!checked || element.checked : custom ?
            !!element.value || !!selected(element) : element.value !== "" ||
            /\d+ items? selected/i.test(element.closest('[data-automation-id=multiselectInputContainer]')?.textContent ?? "");
        const invalid = occupied && (rejected.has(element) || !element.validity.valid || element.matches("[aria-invalid=true]"));
        const siteOnly = invalid || radios.some(r => !available(r)) || hiddenRadio;
        const fingerprint = JSON.stringify([context.kind, label, kind, auto, custom ? [] : options, hint, section, row, limit, custom, siteOnly, meta]);
        if (learning && protect && !section && !custom && (!toggle || radios.length) && !protect({ label, hint, siteOnly, ...meta })) {
            const key = identityStep + fingerprint;
            const previous = prior?.get(element);
            const id = occupied && previous?.fingerprint === key ? previous.id : identify(element, fingerprint);
            const url = location.href;
            for (const node of radios.length ? radios : [element]) {
                const read = (): Edit | undefined => {
                    if (location.href !== url || !area.contains(node) || !available(node) || !node.validity.valid ||
                        node.matches("[aria-invalid=true]") || labelOf(element) !== raw ||
                        (node instanceof HTMLInputElement && (toggle ? !node.checked : node.type !== kind))) return;
                    const value = (toggle ? radioText(node as HTMLInputElement) :
                        select ? element.selectedOptions[0]?.label : element.value)?.trim();
                    if (!value || value.length > 5000 || select && !element.value) return;
                    return { field: { id, label, hint, kind, autocomplete: auto, options, limit, ...meta }, value, url, fingerprint: key };
                };
                world.watch?.set(node, { fingerprint: key, id, read });
                const edit = world.changed?.get(node);
                if (edit?.fingerprint === key && occupied && read()?.value === edit.value)
                    learned.push({ field: edit.field, value: edit.value });
            }
        }
        if (occupied && !invalid) { count(meta.required); ids.delete(element); continue; }
        if (fields.length >= 100) continue;
        const id = identify(element, fingerprint);
        if (operation.action === "focusMenu" && id === operation.id && !siteOnly && custom && workdaySource(element)) {
            if (element.getAttribute("aria-expanded") !== "true") element.click();
            for (let i = 0; i < 15 && element.isConnected && !menuItems(element).length; i++) await wait(60);
            return element.isConnected && !!menuItems(element).length;
        }
        if (operation.action === "focusMenu" && id === operation.id && !siteOnly && custom && platform === "Greenhouse" &&
            element instanceof HTMLInputElement && element.matches('.select__input[role=combobox]') && !menuItems(element).length) {
            element.focus({ preventScroll: true });
            return document.activeElement === element && !element.value && available(element);
        }
        if (operation.action === "fill" && id === operation.id) {
            if (siteOnly) return false;
            world.watch?.delete(element);
            for (const radio of radios) world.watch?.delete(radio);
            if (custom) return choose(element, operation.value, label);
            if (toggle) {
                const matches = radios.length ? radios.filter(r => radioText(r) === operation.value) : operation.value === "Yes" ? [element] : [];
                if (matches.length !== 1) return false;
                ids.delete(element);
                matches[0].click();
                return verify(element, () => matches[0].checked);
            }
            if (select) {
                const matches = Array.from(element.options).filter(o => !o.matches(":disabled") && !o.hidden &&
                    o.value && o.label.trim() === operation.value);
                if (matches.length !== 1) return false;
                element.selectedIndex = matches[0].index;
            } else {
                if (limit !== undefined && operation.value.length > limit) return false;
                if (kind !== "textarea" && /[\r\n]/.test(operation.value)) return false;
                if (element instanceof HTMLButtonElement) return false;
                inputValue(element, operation.value);
                if (!element.validity.valid || element.value !== operation.value) {
                    inputValue(element, "");
                    rejected.add(element);
                    return false;
                }
            }
            if (operation.capture && (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement)) {
                const controls = world.watchedAnswers ??= new WeakMap();
                controls.get(element)?.abort();
                const controller = new AbortController();
                controls.set(element, controller);
                const capture = operation.capture;
                const original = labelOf(element);
                element.addEventListener("input", event => {
                    if (!event.isTrusted || labelOf(element) !== original || !element.matches("textarea,input[type=text],input:not([type])") ||
                        !visible(element) || world.fieldPosting !== posting || !area.contains(element)) return;
                    const changes = world.answerChanges ??= new Map();
                    changes.set(capture.question, { ...capture, answer: element.value.slice(0, 5000) });
                }, { signal: controller.signal });
            }
            const url = location.href;
            const originalLabel = labelOf(element);
            notify(element);
            const value = operation.value;
            await wait(75);
            let current = element;
            // Workday remounts controlled text inputs on change. A replacement
            // may confirm an existing write, never authorize a second one.
            if (location.href !== url || world.fieldPosting !== posting) return false;
            if (!element.isConnected && platform === "Workday" && element instanceof HTMLInputElement && element.id && element.name) {
                const replacements = area.querySelectorAll("#" + CSS.escape(element.id));
                const node = replacements[0];
                if (replacements.length !== 1 || !(node instanceof HTMLInputElement) || node.name !== element.name ||
                    node.type !== element.type || labelOf(node) !== originalLabel || !available(node)) return false;
                current = node;
            }
            return verify(current, () => current instanceof HTMLSelectElement ?
                current.selectedOptions[0]?.label.trim() === value : current.value === value ||
                kind === "tel" && /^[+\d() .-]+$/.test(value) && /^[+\d() .-]+$/.test(current.value) &&
                current.value.replace(/[() .-]/g, "") === value.replace(/[() .-]/g, ""), 0);
        }
        const phoneCountry = platform === "Greenhouse" && element.id === "country" && !!area.querySelector("#phone");
        fields.push({ id, label, hint, kind, autocomplete: auto, options, section, row, limit, custom,
            ...meta, siteOnly, phoneCountry, source, hasPortfolio: !!area.querySelector('input[name="urls[Portfolio]"]'), unverified: invalid || rejected.has(element) });
    }
    // Greenhouse replaces the input during an upload. A progress indicator
    // or a detached FileList is not a receipt from the live form.
    function receipt(group: Element, name: string) {
        return area.contains(group) && visible(group) && !group.querySelector('[role=progressbar],[role=alert],[aria-invalid=true]') &&
            Array.from(group.querySelectorAll<HTMLElement>("*")).some(node => visible(node) && node.innerText?.trim() === name);
    }
    async function attach(element: HTMLInputElement, pdf: string, name: string) {
        const originalURL = location.href;
        const group = platform === "Greenhouse" ? element.closest(".file-upload[role=group]") : null;
        const bytes = Uint8Array.from(atob(pdf), char => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name, { type: "application/pdf" }));
        element.files = transfer.files;
        notify(element);
        for (let i = 0; i < 30; i++) {
            await wait(platform === "Ashby" ? 450 : 150);
            if (headings().some(errorTitle) || location.href !== originalURL || world.fieldPosting !== posting || !area.isConnected) return false;
            if (area.contains(element) && !element.matches(':invalid,[aria-invalid=true]') &&
                element.files.length === 1 && element.files[0].name === name && element.files[0].size === bytes.length &&
                !group?.querySelector('[role=progressbar],[role=alert]')) return true;
            if (!group || !area.contains(group)) return false;
            if (receipt(group, name)) return true;
            if (!group.querySelector('[role=progressbar]')) return false;
        }
        return false;
    }
    let resumeAttached = false;
    let pendingUpload = false;
    if (platform === "Greenhouse" && applying) {
        for (const group of area.querySelectorAll('.file-upload[role=group]')) {
            if (!visible(group) || group.querySelector('input[type=file]')) continue;
            const label = group.getAttribute("aria-labelledby");
            const letter = label === "upload-label-cover_letter";
            if (!letter && label !== "upload-label-resume") continue;
            const required = group.matches('[aria-required=true]');
            if (receipt(group, letter ? "Cover Letter.pdf" : "Resume.pdf")) {
                if (letter) count(required);
                else resumeAttached = true;
            } else if (group.querySelector('[role=progressbar],[role=alert]')) {
                pendingUpload = true;
                if (letter && fields.length < 100) fields.push({ id: identify(group, "pendingLetter"), label: "Cover Letter",
                    kind: "file", required, siteOnly: true, unverified: true, autocomplete: "", options: [] });
            }
        }
    }
    let resume: string | undefined;
    if (files.length === 1) {
        const { element, label } = files[0];
        if (element.files?.length) ids.delete(element);
        else {
            resume = identify(element, JSON.stringify(["resume", label, element.accept]));
            if (operation.action === "upload" && !operation.letter && resume === operation.id)
                return attach(element, operation.pdf, "Resume.pdf");
        }
    }
    const add: AddRow[] = [];
    for (const button of context.area.querySelectorAll<HTMLButtonElement>('button[type="button"]')) {
        if (!available(button) || button.form?.querySelector('input[type="password"]')) continue;
        const label = (button.innerText || button.getAttribute("aria-label") || "").trim().replace(/^\+\s*/, "").replace(/\s+/g, " ");
        if (!/^add(?: another| more| new)?(?: work experience| employment| education| project| experience| school)?$/i.test(label)) continue;
        const section = classify(label) ?? sectionOf(button);
        if (!section || !applying) continue;
        const id = identify(button, JSON.stringify([location.href, label, section]));
        if (operation.action === "add" && id === operation.id && section === operation.section) {
            button.click();
            return true;
        }
        add.push({ id, section, count: totals[section] });
    }
    let next: string | undefined;
    const number = heading.match(/\bstep\s+(\d+)\s+(?:of|\/)\s*(\d+)\b/i);
    const allButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button,input[type=submit],[role=button]")).filter(visible);
    const unsafe = /submit|finish|review|confirm|declar|consent|signature|attest|certify|agree|voluntary|disclosure|self.identif|提交|确认/i;
    const candidates = allButtons.filter(button => area.contains(button) && button.matches('button[type="button"]') &&
        available(button) && !button.hasAttribute("form") && /^(next( step)?|save and continue|continue|下一步)$/i.test(button.innerText.trim()));
    if (applying && number && +number[1] > 0 && +number[1] < +number[2] && +number[2] <= 20 &&
        !fields.length && !resume && !siteError && !pendingUpload && candidates.length === 1 && !unsafe.test(heading) &&
        !Array.from(area.querySelectorAll('[role=radiogroup],[role=checkbox]')).some(group => visible(group) &&
            !group.matches('[aria-checked=true]') && !group.querySelector('[aria-checked=true]')) &&
        !controls.some(c => c instanceof HTMLInputElement && c.type === "radio" && visible(c) &&
            !controls.some(other => other instanceof HTMLInputElement && other.type === "radio" &&
                other.name === c.name && other.form === c.form && other.checked)) &&
        !allButtons.some(b => unsafe.test([b.innerText, b.value, b.getAttribute("aria-label"), b.title, b.id, b.name, b.getAttribute("onclick")].join(" "))) &&
        !area.querySelector(':invalid,[aria-invalid=true],[aria-busy=true],[role=alert],input[type=checkbox]:not(:checked)') &&
        !controls.some(c => visible(c) && (unsafe.test(labelOf(c)) ||
            c.matches('input:not([type=radio],[type=checkbox],[type=hidden],[type=button],[type=submit]),select,textarea') && !c.value))) {
        const button = candidates[0];
        next = identify(button, JSON.stringify(["next", button.innerText, number[0]]));
        if (operation.action === "next" && operation.id === next) {
            ids.delete(button);
            // Even a type=button can synchronously request a native submit.
            function preventSubmit(event: Event) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
            window.addEventListener("submit", preventSubmit, true);
            try { button.click(); }
            finally { window.removeEventListener("submit", preventSubmit, true); }
            return true;
        }
    }
    if (operation.action !== "scan") return false;
    if (learning) world.changed?.clear();
    const final = allButtons.some(b => /^(submit( (my )?application)?|finish|提交申请)$/i.test(b.innerText.trim()));
    const guest = applying && allButtons.some(b => /^(sign in|log in)$/i.test(b.innerText.trim()));
    const token = identify(document.documentElement, JSON.stringify([context.kind, fields.map(f => f.id), add, resume, next, guest, final]));
    return { fields, add, resume, completed, requiredComplete, resumeRequired: files.length === 1 && files[0].required,
        resumeAttached: !siteError && (resumeAttached || files.length === 1 && !!files[0].element.files?.length), next, nextLabel: next && candidates[0].innerText.trim(), step, token, guest, final, progress: number?.[0], heading: heading.slice(0, 180),
        platform: applying ? platform : undefined, learned };
}
