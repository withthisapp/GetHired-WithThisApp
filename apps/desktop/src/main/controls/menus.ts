/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Menus
 */

import type { Control, ControlRuntime } from "./runtime.ts";

export function createMenus(runtime: ControlRuntime, normalize: (value: string) => string) {
    const { platform, area, available, ids, wait, world, posting, inputValue, verify, rejected } = runtime;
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
    return { selected, workdaySource, menuItems, choose };
}
