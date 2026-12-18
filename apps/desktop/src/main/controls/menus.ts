/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Menus
 */

import type { Control, ControlRuntime } from "./runtime.ts";

export function createMenus(runtime: ControlRuntime) {
    const { platform, available, wait } = runtime;
    function selected(element: Control) {
        const container =
            element.closest(".select__control,[class*='-control'],[data-automation-id=multiselectInputContainer]") ??
            element.parentElement?.parentElement;
        const chip = container?.querySelector<HTMLElement>(
            '.select__single-value,[class*="singleValue"],[class*="multiValue"],[data-automation-id=selectedItem]',
        );
        return (
            chip?.innerText ||
            element.getAttribute("aria-valuetext") ||
            (element instanceof HTMLButtonElement &&
            !/^(select|choose|please select|search|select one|select an option)?[.… ]*$/i.test(element.innerText.trim())
                ? element.innerText
                : "")
        );
    }

    function workdaySource(element: Control) {
        return platform === "Workday" && element.matches("button[type=button][name=source][aria-haspopup=listbox]");
    }

    function menuItems(element: Control) {
        const list = document.getElementById(
            element.getAttribute("aria-controls") || element.getAttribute("aria-owns") || "",
        );
        if (
            (workdaySource(element) || (platform === "Workday" && element.id.startsWith("primaryQuestionnaire--"))) &&
            (!list?.matches("[role=listbox]") || element.getAttribute("aria-expanded") !== "true")
        ) {
            return [];
        }
        const scope =
            list ??
            (platform === "Lever" && element.name === "location"
                ? element.parentElement?.querySelector(".dropdown-results")
                : null) ??
            element.parentElement?.querySelector("[role=listbox]") ??
            element
                .closest(
                    ".select__container,.select__control,.location-input,[data-automation-id^=formField],.ashby-application-form-field-entry",
                )
                ?.parentElement?.querySelector("[role=listbox],.select__menu,.location-results") ??
            (element.getAttribute("aria-expanded") === "true" &&
            document.querySelectorAll("[role=listbox]").length === 1
                ? document.querySelector("[role=listbox]")
                : null);
        if (!scope) {
            return [];
        }
        return Array.from(
            scope.querySelectorAll<HTMLElement>(
                "[role=option],.dropdown-results > *,.select__option,[data-automation-id=promptOption],.location-result",
            ),
        ).filter(
            (node) =>
                available(node) &&
                !node.matches("input,label") &&
                (!node.closest("label") ||
                    (platform === "Lever" &&
                        node.matches(".dropdown-location") &&
                        node.closest("label") === element.closest("label"))) &&
                !node.querySelector("a,button,input,label,[formaction]"),
        );
    }

    async function focus(element: Control) {
        if (
            platform === "Workday" &&
            element.matches('button[type=button][id^="primaryQuestionnaire--"][aria-haspopup=listbox]')
        ) {
            const opened = element.getAttribute("aria-expanded") !== "true";
            if (opened) {
                element.click();
            }
            for (let i = 0; i < 12 && element.isConnected && !menuItems(element).length; i++) {
                await wait(50);
            }
            const choices = menuItems(element)
                .map((o) => o.innerText.trim())
                .filter((t) => t && t.length <= 500);
            if (opened && element.isConnected && element.getAttribute("aria-expanded") === "true") {
                element.click();
            }
            return choices.length <= 100 ? choices : [];
        }
        if (workdaySource(element)) {
            if (element.getAttribute("aria-expanded") !== "true") {
                element.click();
            }
            for (let i = 0; i < 15 && element.isConnected && !menuItems(element).length; i++) {
                await wait(60);
            }
            return element.isConnected && !!menuItems(element).length;
        }
        if (
            platform === "Greenhouse" &&
            element instanceof HTMLInputElement &&
            element.matches(".select__input[role=combobox]") &&
            !menuItems(element).length
        ) {
            element.focus({ preventScroll: true });
            return document.activeElement === element && !element.value && available(element);
        }

        return undefined;
    }

    return { selected, menuItems, focus, workdaySource };
}
