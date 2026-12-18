/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Controls
 */

import type { AddRow, privacy } from "@get-hired/career-application";
import type { classifyPage } from "./context.ts";
import type { Operation } from "./page.ts";

import { createRuntime, type Control, type Edit } from "./controls/runtime.ts";
import { createMenus } from "./controls/menus.ts";
import { inspectGroups } from "./controls/groups.ts";
import { createFiles } from "./controls/files.ts";

// Serialize the same named functions in both top-level and embedded forms.
const helpers = { createRuntime, createMenus, inspectGroups, createFiles };
export const controlHelpers = "({" + Object.entries(helpers).map(([name, fn]) => name + ":" + fn.toString()).join(",") + "})";

// Serialized into the isolated world. Keep DOM references, user edits and
// upload bytes out of the observer snapshot.
export async function inspectControls(operation: Operation, context: ReturnType<typeof classifyPage>, normalize: (value: string) => string, tools: typeof helpers, posting?: string, protect?: typeof privacy) {
    const runtime = tools.createRuntime(operation, context, posting);
    const { area, platform, applying, world, ids, rejected, identify, visible, available, verify, wait, fields, count,
        labelOf, metadata, titleSelector, clean, siteError, heading, step, identityStep, classify, sectionOf, source, learning, prior,
        learned, inputValue, notify } = runtime;
    const { selected, workdaySource, menuItems, choose } = tools.createMenus(runtime, normalize);
    const files = tools.createFiles(runtime);
    const groups = { work: new Set<Element>(), project: new Set<Element>(), education: new Set<Element>() };
    const counts = new Map<string, number>();
    const totals = { work: 0, education: 0, project: 0 };
    const controls = Array.from(area.querySelectorAll<Control>('input,textarea,select,button[type=button][aria-haspopup=listbox],button[type=button][role=combobox]'));
    const handled = new Set<Element>();
    const grouped = await tools.inspectGroups(runtime, handled);
    if (grouped !== undefined) return grouped;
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
            if (fields.length < 100) fields.push({
                id: identify(element, "disabled" + raw), label: clean(raw), ...metadata(element, raw),
                kind: "select", siteOnly: true, unverified: true, options: [], autocomplete: ""
            });
            continue;
        }
        if (element.matches('[data-automation-id="beecatcher"]') || element.form?.querySelector('input[type="password"]') ||
            element.matches(":disabled,[aria-disabled=true]")) continue;
        const raw = labelOf(element);
        const meta = metadata(element, raw);
        let label = clean(raw);
        if (element instanceof HTMLInputElement && element.type === "file") {
            const attached = files.inspect(element, label, meta);
            if (attached !== undefined) return attached;
            continue;
        }
        const select = element instanceof HTMLSelectElement;
        const custom = platform === "Lever" && element.name === "location" || element.matches('input:is([type=text],[type=search],:not([type]))[role=combobox],button[type=button]:is([role=combobox],[aria-haspopup=listbox])');
        const toggle = element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type);
        const kind = select || custom || toggle ? "select" : element.type;
        const hiddenRadio = toggle && element.type === "radio" && !available(element) && Array.from(element.labels ?? []).some(visible);
        if (!["text", "email", "tel", "url", "textarea", "select", "month", "number", "date"].includes(kind) ||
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
        fields.push({
            id, label, hint, kind, autocomplete: auto, options, section, row, limit, custom,
            ...meta, siteOnly, phoneCountry, source, hasPortfolio: !!area.querySelector('input[name="urls[Portfolio]"]'), unverified: invalid || rejected.has(element)
        });
    }
    const result = files.finish();
    if (result instanceof Promise) return result;
    const { resume, pendingUpload, resumeRequired, resumeAttached } = result;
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
    return {
        fields, add, resume, ...runtime.totals(), resumeRequired,
        resumeAttached, next, nextLabel: next && candidates[0].innerText.trim(), step, token, guest, final, progress: number?.[0], heading: heading.slice(0, 180),
        platform: applying ? platform : undefined, learned
    };
}
