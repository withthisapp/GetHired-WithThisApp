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
    const { available, visible, titleSelector, classify, sectionOf, clean, labelOf, rejected } = runtime;
    const { menuItems, selected } = menus;
    const groups = { work: new Set<Element>(), project: new Set<Element>(), education: new Set<Element>() };
    const counts = new Map<string, number>();
    const workdayRows = new Map<string, number>();
    const totals = { work: 0, education: 0, project: 0 };
    const radioText = (node: HTMLInputElement) =>
        clean(node.labels?.[0]?.innerText || node.getAttribute("aria-label") || node.value);

    function rowFor(element: Control, label: string, section: ReturnType<typeof classify>) {
        let row: number | undefined;
        if (section) {
            // From and To are separate fieldsets in the same Workday row.
            // Group by the site's row ID, including occupied controls.
            const record = runtime.workdayStep && /^(workExperience|education)-\d+(?=--)/.exec(element.id);
            if (record && section === (record[1] === "workExperience" ? "work" : "education")) {
                const known = workdayRows.get(record[0]);
                if (known !== undefined) {
                    return known;
                }
                const index = totals[section]++;
                workdayRows.set(record[0], index);
                return index;
            }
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
        // A popup editor searches the trigger's options. It is never another
        // application field. Likewise a combobox may render a separate arrow.
        if (element.closest("[role=listbox],[role=tree],[role=option],[role=treeitem]")) {
            return;
        }
        const wrapper = element.parentElement?.closest<HTMLElement>("[role=combobox]");
        if (
            wrapper &&
            element instanceof HTMLButtonElement &&
            (wrapper.querySelector("input:not([type=hidden])") || wrapper.querySelectorAll("button").length !== 1)
        ) {
            return;
        }
        let label = clean(wrapper?.getAttribute("aria-label") || raw);
        if (wrapper?.matches("[aria-required=true]")) {
            meta.required = true;
        }
        const datePart = runtime.workDate(element);
        const current = runtime.currentJob(element);
        if (datePart) {
            label = datePart.label;
            // The segment label already includes its date range. Keep any
            // other instructions for classification and privacy checks.
            if (meta.group === (label.startsWith("Start") ? "From" : "To")) {
                meta.group = undefined;
            }
            if (meta.help === "use right and left arrows to navigate spin buttons") {
                meta.help = undefined;
            }
        }
        if (
            runtime.workdayStep &&
            /^education-\d+--fieldOfStudy$/.test(element.id) &&
            meta.help === "0 items selected"
        ) {
            meta.help = undefined;
        }
        const select = element instanceof HTMLSelectElement;
        const toggle = element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type);
        const control = toggle && element.type === "radio" ? "radio" : menus.kind(element);
        const custom = !select && !toggle && !!control && (control !== "date" || element instanceof HTMLButtonElement);
        const type = "type" in element ? element.type : "select";
        const basic = select || custom || toggle ? "select" : type;
        const kind = control === "date" && type !== "month" ? "date" : basic;
        const hiddenRadio =
            toggle && element.type === "radio" && !available(element) && Array.from(element.labels ?? []).some(visible);
        if (
            !["text", "email", "tel", "url", "textarea", "select", "month", "number", "date"].includes(kind) ||
            (!hiddenRadio &&
                !datePart &&
                !current &&
                (!available(element) || element.clientWidth < (custom ? 1 : 8) || element.clientHeight < 8))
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
        const section =
            datePart || current
                ? "work"
                : (classify(element.getAttribute("name") ?? "") ??
                  sectionOf(element) ??
                  (standaloneSchool ? "education" : undefined));
        if (!section && kind === "month") {
            return;
        }
        const hint = [
            element.getAttribute("name"),
            element.id,
            element.getAttribute("placeholder"),
            element.getAttribute("data-automation-id"),
            ...radios.map(labelOf),
        ]
            .join(" ")
            .slice(0, 500);
        if (section && !datePart && /month|year/i.test(label + hint)) {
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
                .map(menus.text)
                .filter(Boolean)
                .map((text) => ({ text, value: text }));
        } else {
            options = [];
        }
        const limit = "maxLength" in element && element.maxLength >= 0 ? element.maxLength : undefined;

        const row = rowFor(element, label, section);
        const checked = radios.find((node) => node.checked);
        const multiple = control === "multi" || control === "tokens";
        let occupied;
        if (toggle) {
            occupied = !!checked || element.checked || !!(current && runtime.endedJob(element));
        } else if (datePart) {
            occupied = !!datePart.value;
        } else if (custom) {
            occupied = !!selected(element);
        } else if (select && multiple) {
            occupied = Array.from(element.selectedOptions).some((item) => !!item.value);
        } else {
            occupied =
                ("value" in element && element.value !== "") ||
                /\d+ items? selected/i.test(
                    element.closest("[data-automation-id=multiselectInputContainer]")?.textContent ?? "",
                );
        }
        const pending =
            custom &&
            ((!occupied &&
                (!!menus.hidden(element)?.value ||
                    /\b[1-9]\d* items? selected\b/i.test(
                        element.closest("[data-automation-id=multiselectInputContainer]")?.textContent ?? "",
                    ))) ||
                (element instanceof HTMLInputElement && !!element.value && (!occupied || multiple)));
        const invalid =
            pending ||
            (occupied &&
                (rejected.has(element) ||
                    ("validity" in element && !element.validity.valid) ||
                    element.matches("[aria-invalid=true]")));
        const appendable = multiple && occupied && !invalid;
        // Native radios may be transparent beneath a visible, associated
        // label. Require one complete group and an actionable label per input.
        const group = element.closest(
            "fieldset,[role=radiogroup],.application-question,.ashby-application-form-field-entry",
        );
        const labelledRadio = (r: HTMLInputElement) => {
            const caption = r.labels?.[0];
            return (
                group &&
                caption &&
                r.labels.length === 1 &&
                caption.control === r &&
                group.contains(caption) &&
                group.contains(r) &&
                available(caption) &&
                !caption.querySelector("a,button,[formaction],[role=link]") &&
                !r.closest(
                    "[hidden],[inert],[aria-hidden=true],[aria-disabled=true],button,a,[formaction],[role=link]",
                ) &&
                !r.matches(":disabled,[readonly]") &&
                r.checkVisibility({ visibilityProperty: true }) &&
                r.getClientRects().length > 0 &&
                getComputedStyle(r).opacity === "0"
            );
        };
        const siteOnly =
            invalid ||
            radios.some((r) => !available(r) && !labelledRadio(r)) ||
            !!(
                runtime.workdayStep &&
                /\b(voluntary disclosures?|self.identif\w*|review)\b/i.test(runtime.workdayStep.innerText)
            );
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
            appendable,
            siteOnly,
            meta,
        ]);

        return {
            element,
            datePart,
            raw,
            meta,
            label,
            select,
            custom,
            control,
            virtual: custom && menus.virtual(element),
            appendable,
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
