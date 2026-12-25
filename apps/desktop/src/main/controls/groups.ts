/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Groups
 */

import type { Field, privacy } from "@get-hired/career-application";
import type { ControlRuntime } from "./runtime.ts";

export async function inspectGroups(
    runtime: ControlRuntime,
    handled: Set<Element>,
    bindChoice: (parent: Element, label: string, affirmative: boolean) => void,
    protect?: typeof privacy,
) {
    const {
        area,
        platform,
        applying,
        operation,
        visible,
        available,
        fields,
        count,
        metadata,
        clean,
        wrapperSelector,
        titleSelector,
        identify,
        wait,
        verify,
        rejected,
    } = runtime;
    // A virtualized Workday list and Lever's multi-select answers each
    // represent one question. An individual "No" must never map to "Yes".
    if (applying && (platform === "Workday" || platform === "Lever")) {
        const lever = platform === "Lever";
        const selector = lever
            ? ".application-question:has(.application-label.multiple-select)"
            : 'fieldset[id^="primaryQuestionnaire--"][data-automation-id$="-CheckboxGroup"]';
        for (const group of area.querySelectorAll<HTMLElement>(selector)) {
            const boxes = Array.from(group.querySelectorAll<HTMLInputElement>("input[type=checkbox]"));
            if (!visible(group) || !boxes.length) {
                continue;
            }
            boxes.forEach((input) => handled.add(input));
            const raw = lever
                ? group.querySelector<HTMLElement>(".application-label")?.innerText
                : group.closest("[data-automation-id^=formField]")?.querySelector("legend")?.innerText;
            if (!raw || fields.length >= 100) {
                continue;
            }
            const meta = metadata(group, raw);
            meta.required ||= boxes.some((box) => box.required);
            if (
                boxes.some((box) => box.checked) &&
                !group.matches("[aria-invalid=true]") &&
                !group.querySelector("[aria-invalid=true],input:invalid")
            ) {
                count(meta.required);
            } else {
                fields.push({
                    id: identify(group, raw),
                    label: clean(raw).slice(0, 500),
                    ...meta,
                    kind: "checkbox",
                    siteOnly: true,
                    options: [],
                    autocomplete: "",
                });
            }
        }
    }
    // Ashby puts voluntary disclosures in a sibling form container.
    // Only these named radio groups with exact labels support explicit disclosure rules.
    if (platform === "Ashby" && applying) {
        for (const group of document.querySelectorAll<HTMLElement>(".ashby-application-form-container fieldset")) {
            if (area.contains(group) || !visible(group) || !group.querySelector("input[type=radio]")) {
                continue;
            }
            const raw = group.querySelector<HTMLElement>(".ashby-application-form-question-title")?.innerText ?? "";
            if (!/^(gender|race|ethnicity|veteran status|disability status)$/i.test(clean(raw))) {
                continue;
            }
            const meta = metadata(group, raw);
            if (group.querySelector(":checked")) {
                count(meta.required);
                continue;
            }
            const radios = Array.from(group.querySelectorAll<HTMLInputElement>("input[type=radio]"));
            const options = radios.map((r) => {
                const text = (r.labels?.[0]?.innerText || r.getAttribute("aria-label") || "").trim();
                return { text, value: text };
            });
            const sibling = group.closest(".ashby-survey-form-container");
            const siteOnly =
                radios.length < 2 ||
                !sibling ||
                !area.matches(".ashby-application-form-container") ||
                sibling.parentElement !== area.parentElement ||
                area.parentElement?.querySelectorAll(":scope > .ashby-application-form-container").length !== 1 ||
                radios.some(
                    (r, i) =>
                        !r.name ||
                        r.name !== radios[0]?.name ||
                        !r.labels?.[0] ||
                        !available(r.labels[0]) ||
                        !group.contains(r.labels[0]) ||
                        r.matches(":disabled,[aria-disabled=true]") ||
                        !r.matches(".ashby-application-form-input-radio-group-option-radio") ||
                        !options[i]?.text ||
                        options[i].text.length > 180 ||
                        r.form?.querySelector("input[type=password]"),
                );
            const id = identify(group, JSON.stringify([raw, meta, options, siteOnly]));
            if (operation.action === "fill" && id === operation.id && !siteOnly) {
                const match = radios.filter((_, i) => options[i]?.text === operation.value);
                if (match.length !== 1) {
                    return false;
                }
                const selectedOption = match[0];
                if (!selectedOption) {
                    return false;
                }
                selectedOption.click();
                await wait(120);
                return group.isConnected && visible(group) && selectedOption.isConnected && selectedOption.checked;
            }
            if (fields.length < 100) {
                fields.push({
                    id,
                    label: clean(raw),
                    ...meta,
                    kind: "select",
                    siteOnly,
                    options,
                    autocomplete: "",
                });
            }
        }
    }
    // Some providers render Yes/No as submit buttons with a hidden checkbox.
    // Show the question, but only activate explicit non-submit choices.
    for (const group of area.querySelectorAll<HTMLElement>(
        ".ashby-application-form-input-yesno,[role=radiogroup],.ashby-application-form-field-entry,fieldset,[role=group]",
    )) {
        if (!visible(group) || handled.has(group) || group.closest("form")?.querySelector("input[type=password]")) {
            continue;
        }
        const choices = Array.from(group.querySelectorAll<HTMLElement>("button,[role=radio]:not(input)")).filter(
            visible,
        );
        const yesNo =
            choices.length === 2 &&
            ["yes", "no"].every((v) => choices.some((b) => b.innerText.trim().toLowerCase() === v));
        if (!yesNo && !(choices.length >= 2 && choices.every((b) => b.matches("[role=radio]")))) {
            continue;
        }
        if (choices.some((b) => handled.has(b))) {
            continue;
        }
        const wrap = group.closest(wrapperSelector) ?? group;
        const raw = group.getAttribute("aria-label") || wrap.querySelector<HTMLElement>(titleSelector)?.innerText;
        if (!raw || raw.length > 500) {
            continue;
        }
        const label = clean(raw);
        const meta = metadata(group, raw);
        const options = choices.map((b) => ({ text: b.innerText.trim(), value: b.innerText.trim() }));
        const active = (b: Element) =>
            b.matches('[aria-checked=true],[aria-pressed=true],[data-state=checked],[class*="_selected_"]');
        choices.forEach((b) => handled.add(b));
        group.querySelectorAll("input[type=checkbox],input[type=radio]").forEach((b) => handled.add(b));
        const selected = choices.filter(active);
        if (yesNo && !meta.group && !meta.help && !group.matches("[aria-invalid=true]")) {
            bindChoice(group, label, selected.length === 1 && selected[0]?.innerText.trim().toLowerCase() === "yes");
        }
        // Ashby uses untyped buttons outside any form. A form owner, link,
        // submit override or missing state signal always disqualifies them.
        const ashby =
            platform === "Ashby" &&
            yesNo &&
            choices.every(
                (b) =>
                    b instanceof HTMLButtonElement &&
                    b.matches(
                        ".ashby-application-form-input-yesno-option:is([aria-pressed=false],[aria-pressed=true]):not([type]):not(:disabled)",
                    ) &&
                    !b.form &&
                    !b.closest("form,a,[form],[formaction],[aria-disabled=true],[role=link]") &&
                    !b.children.length &&
                    b.dataset.option === b.innerText.trim().toLowerCase(),
            );
        const siteOnly =
            !ashby &&
            choices.some(
                (b) =>
                    !available(b) ||
                    b.matches("button:not([type=button]),[form]") ||
                    !!b.querySelector("button,a,input,[formaction]") ||
                    !b.matches("[aria-checked],[aria-pressed],[data-state]"),
            );
        const fingerprint = JSON.stringify([label, options, meta, siteOnly]);
        const id = identify(group, fingerprint);
        const field: Field = {
            id,
            label,
            kind: "select",
            control: "radio",
            autocomplete: "",
            options,
            ...meta,
            siteOnly,
            unverified: rejected.has(group),
        };
        // Some controls mirror the pressed option in a hidden input. Only
        // trust a verified click on the one visibly selected choice.
        if (
            runtime.learning &&
            protect &&
            protect(field) !== "manual" &&
            !field.unverified &&
            !group.matches("[aria-invalid=true]") &&
            new Set(options.map((o) => o.text)).size === choices.length
        ) {
            for (const choice of choices) {
                const prior = runtime.prior?.get(choice);
                if (prior?.clicked && prior.id === id && selected.length === 1 && selected[0] === choice) {
                    runtime.learned.push({ field, value: choice.innerText.trim() });
                }
                runtime.world.watch?.set(choice, { id, fingerprint });
            }
        }
        if (selected.length || group.querySelector("input:checked")) {
            count(meta.required);
            continue;
        }
        if (operation.action === "fill" && id === operation.id) {
            const match = choices.filter((b) => b.innerText.trim() === operation.value);
            if (siteOnly || match.length !== 1) {
                return false;
            }
            const selectedOption = match[0];
            if (!selectedOption) {
                return false;
            }
            selectedOption.click();
            return verify(
                group,
                () => group.contains(selectedOption) && active(selectedOption) && choices.filter(active).length === 1,
            );
        }
        if (fields.length < 100) {
            fields.push(field);
        }
    }

    return undefined;
}
