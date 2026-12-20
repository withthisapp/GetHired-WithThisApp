/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Adapters
 */

import type { Control } from "./labels.ts";

// Register platform exceptions at discovery. Neither the resolver nor a
// host-specific selector can grant permission to write an answer.
export function controlAdapters(platform: string | undefined) {
    const lever = (node: Control) => platform === "Lever" && node.matches("input[name=location]");
    const source = (node: Control) =>
        platform === "Workday" && node.matches("button[type=button][name=source][aria-haspopup=listbox]");
    const questionnaire = (node: Control) =>
        platform === "Workday" &&
        node.matches('button[type=button][id^="primaryQuestionnaire--"][aria-haspopup=listbox]');
    const react = (node: Control) => node.matches("input.select__input[role=combobox]");
    const greenhouse = (node: Control) => platform === "Greenhouse" && react(node);
    const calendar = (node: Control) =>
        node.matches("button[type=button][aria-haspopup=dialog][aria-controls]") &&
        /\bdate\b/i.test(node.getAttribute("aria-label") ?? "");
    const containers = [".select__container", ".select__control", "[class*='-control']", ".location-input:not(input)"];
    if (platform === "Lever") {
        // Lever also puts location-input on the editor itself. Its results
        // and selectedLocation receipt are siblings in the same field.
        containers.push(".application-field:has(> input.location-input[name=location])");
    }
    if (platform === "Ashby") {
        containers.push(".ashby-application-form-field-entry");
    }
    if (platform === "Workday") {
        containers.push("[data-automation-id=multiselectInputContainer]", "[data-automation-id^=formField]");
    }
    const selector = [
        "input",
        "textarea",
        "select",
        "button[type=button]:is([aria-haspopup=listbox],[aria-haspopup=tree],[aria-haspopup=dialog],[role=combobox])",
        "[role=combobox] button[type=button]",
        "div[role=combobox][tabindex]:not([contenteditable]):not(:has(input:not([type=hidden]),button,select,textarea))",
    ].join(",");
    return { selector, widgets: containers.join(","), lever, source, questionnaire, greenhouse, calendar };
}
