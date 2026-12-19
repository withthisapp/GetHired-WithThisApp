/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Describe
 */

import type { ControlRuntime, Control } from "./runtime.ts";
import type { createMenus } from "./menus.ts";

type Inspector = ReturnType<typeof createInspector>;
export type InspectedControl = NonNullable<ReturnType<Inspector["describe"]>>;

// A single pass numbers history rows, including occupied controls, before any
// values are filtered. Identity includes the step context but never a typed value.
export function createInspector(
    runtime: ControlRuntime,
    menus: ReturnType<typeof createMenus>,
    controls: Control[],
    pageKind: string,
) {
    const { platform, available, visible, titleSelector, classify, sectionOf, clean, labelOf, rejected } = runtime;
    const { menuItems, selected } = menus;
    const groups = { work: new Set<Element>(), project: new Set<Element>(), education: new Set<Element>() };
    const counts = new Map<string, number>();
    const totals = { work: 0, education: 0, project: 0 };
    const radioText = (node: HTMLInputElement) =>
        clean(node.labels?.[0]?.innerText || node.getAttribute("aria-label") || node.value);

    function rowFor(element: Control, label: string, section: ReturnType<typeof classify>) {
        let row: number | undefined;
        if (section) {
            const key =
                section +
                ":" +
                label
                    .toLowerCase()
                    .replace(/[\d*#]/g, "")
                    .trim();
            const group =
                element.closest(
                    '[data-history-row],[data-automation-id^="workExperience-"],' +
                        '[data-automation-id^="education-"],.experience-row,.education-row,.project-row',
                ) ?? element.closest("fieldset");
            if (group && group.querySelectorAll("input,textarea,select").length > 1) {
                groups[section].add(group);
            }
            const index = group ? [...groups[section]].indexOf(group) : -1;
            row = Math.max(counts.get(key) ?? 0, index);
            counts.set(key, row + 1);
            totals[section] = Math.max(totals[section], row + 1);
        }

        return row;
    }
    function describe(element: Control, raw: string, meta: ReturnType<ControlRuntime["metadata"]>) {
        let label = clean(raw);
        const select = element instanceof HTMLSelectElement;
        const custom =
            (platform === "Lever" && element.name === "location") ||
            element.matches(
                "input:is([type=text],[type=search],:not([type]))[role=combobox],button[type=button]:is([role=combobox],[aria-haspopup=listbox])",
            );
        const toggle = element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type);
        const kind = select || custom || toggle ? "select" : element.type;
        const hiddenRadio =
            toggle && element.type === "radio" && !available(element) && Array.from(element.labels ?? []).some(visible);
        if (
            !["text", "email", "tel", "url", "textarea", "select", "month", "number", "date"].includes(kind) ||
            (!hiddenRadio &&
                (!available(element) || element.clientWidth < (custom ? 1 : 8) || element.clientHeight < 8)) ||
            (select && element.multiple)
        ) {
            return;
        }
        const auto = ("autocomplete" in element ? element.autocomplete : "").split(" ").at(-1) ?? "";
        if (/password|one-time-code|^cc-|username|webauthn/.test(auto)) {
            return;
        }
        const radios =
            toggle && element.type === "radio" && element.name
                ? controls.filter(
                      (node): node is HTMLInputElement =>
                          node instanceof HTMLInputElement &&
                          node.type === "radio" &&
                          node.name === element.name &&
                          node.form === element.form,
                  )
                : [];
        if (toggle && element.type === "radio") {
            if (radios[0] !== element || radios.length < 2) {
                return;
            }
            const group = element.closest(
                "fieldset,[role=radiogroup],.application-question,.ashby-application-form-field-entry",
            );
            const groupLabel =
                group?.getAttribute("aria-label") || group?.querySelector<HTMLElement>(titleSelector)?.innerText || "";
            label = clean(groupLabel);
            meta.required ||= radios.some((r) => r.required) || /[*✱]/.test(groupLabel);
        }
        const standaloneSchool = /^(university|school|school or university)( name)?:?$/i.test(label);
        const section = classify(element.name) ?? sectionOf(element) ?? (standaloneSchool ? "education" : undefined);
        if (!section && kind === "month") {
            return;
        }
        const hint = [
            element.name,
            element.id,
            element.getAttribute("placeholder"),
            element.getAttribute("data-automation-id"),
            ...radios.map(labelOf),
        ]
            .join(" ")
            .slice(0, 500);
        if (section && /month|year/i.test(label + hint)) {
            const group = element.closest("[data-automation-id^=formField],fieldset,[role=group]");
            const period = [
                label,
                hint,
                group?.getAttribute("data-automation-id"),
                group?.querySelector("legend,label")?.textContent,
            ].join(" ");
            let side;
            if (/start|from/i.test(period)) {
                side = "Start";
            } else if (/end|graduation|\bto\b/i.test(period)) {
                side = "End";
            } else {
                side = "";
            }
            if (side && !/mm\s*\/\s*yyyy/i.test(hint) && !/date$/i.test(label)) {
                label = side + (/month/i.test(label + hint) ? " month" : " year");
            }
        }
        if (!label || label.length > 500) {
            return;
        }
        let options: { text: string; value: string }[];
        if (select) {
            options = Array.from(element.options)
                .filter((o) => o.value && !o.matches(":disabled") && !o.hidden)
                .slice(0, 400)
                .map((o) => ({ text: o.label.trim().slice(0, 160), value: o.value.slice(0, 160) }));
        } else if (radios.length) {
            options = radios.map((node) => ({ text: radioText(node), value: node.value }));
        } else if (toggle) {
            options = [{ text: "Yes", value: "Yes" }];
        } else if (custom) {
            options = menuItems(element)
                .slice(0, 100)
                .map((o) => ({ text: o.innerText.trim(), value: o.innerText.trim() }));
        } else {
            options = [];
        }
        const limit = "maxLength" in element && element.maxLength >= 0 ? element.maxLength : undefined;

        const row = rowFor(element, label, section);
        const checked = radios.find((node) => node.checked);
        let occupied;
        if (toggle) {
            occupied = !!checked || element.checked;
        } else if (custom) {
            occupied = !!element.value || !!selected(element);
        } else {
            occupied =
                element.value !== "" ||
                /\d+ items? selected/i.test(
                    element.closest("[data-automation-id=multiselectInputContainer]")?.textContent ?? "",
                );
        }
        const invalid =
            occupied && (rejected.has(element) || !element.validity.valid || element.matches("[aria-invalid=true]"));
        const siteOnly = invalid || radios.some((r) => !available(r)) || hiddenRadio;
        const fingerprint = JSON.stringify([
            pageKind,
            label,
            kind,
            auto,
            custom ? [] : options,
            hint,
            section,
            row,
            limit,
            custom,
            siteOnly,
            meta,
        ]);

        return {
            element,
            raw,
            meta,
            label,
            select,
            custom,
            toggle,
            radios,
            kind,
            auto,
            section,
            hint,
            options,
            limit,
            row,
            occupied,
            invalid,
            siteOnly,
            fingerprint,
            radioText,
        };
    }
    return { describe, totals };
}
