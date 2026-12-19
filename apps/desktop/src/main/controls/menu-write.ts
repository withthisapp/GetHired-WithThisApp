/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Menu Write
 */

import type { Control, ControlRuntime } from "./runtime.ts";
import type { createMenus } from "./menus.ts";

export function createMenuWriter(
    runtime: ControlRuntime,
    menus: ReturnType<typeof createMenus>,
    normalize: (value: string) => string,
) {
    const { selected, menuItems, workdaySource } = menus;
    // Some hosted menus still listen to the numeric key code.
    function sendKey(target: Element, key: string, keyCode: number) {
        const init = { key, keyCode, bubbles: true };
        target.dispatchEvent(new KeyboardEvent("keydown", init));
    }

    const { platform, area, available, ids, wait, world, posting, inputValue, verify, rejected } = runtime;

    async function typeSearch(element: HTMLInputElement, search: string, lever: boolean, valid: () => boolean) {
        if (lever) {
            for (const [n, character] of [...search].entries()) {
                if (!valid() || element.value !== [...search].slice(0, n).join("")) {
                    break;
                }
                const init = { bubbles: true, key: character, keyCode: character.toUpperCase().charCodeAt(0) };
                element.dispatchEvent(new KeyboardEvent("keydown", init));
                inputValue(element, element.value + character);
                element.dispatchEvent(
                    new InputEvent("input", { bubbles: true, data: character, inputType: "insertText" }),
                );
                element.dispatchEvent(new KeyboardEvent("keyup", init));
                await wait(24);
            }
        } else {
            inputValue(element, search);
            element.dispatchEvent(new InputEvent("input", { bubbles: true, data: search, inputType: "insertText" }));
        }
    }

    return async function choose(element: Control, value: string, label: string) {
        const originalURL = location.href;
        const place =
            /^(location( \(city\))?|current location|where are you currently located\?|(?:what is your )?current country of residence\??|country|state|country phone code|state or province)$/i.test(
                label,
            );
        const key = (s: string) => (place ? normalize(s) : s.trim().toLowerCase());
        const target = key(value);
        const source = workdaySource(element);
        const channel = (text: string) => key(text.replace(/^Job advertisement\s+-\s+/i, ""));
        const city = /^(?:location(?: \(city\))?|current location|where are you currently located\?)$/i.test(label);
        const lever = city && platform === "Lever" && element.name === "location";
        const bound = () =>
            element.parentElement?.querySelector<HTMLInputElement>("input[type=hidden][name=selectedLocation]")?.value;
        if (lever && bound()) {
            return false;
        }
        const equivalent = (s: string) =>
            key(s) === target ||
            (city && target.endsWith(",us") && target.split(",").length === 3 && key(s) + ",us" === target);
        const search = place && value.includes(",") ? value.slice(0, value.indexOf(",")).trim() : value;
        const identity = ids.get(element);
        const valid = () =>
            element.isConnected &&
            available(element) &&
            ids.get(element) === identity &&
            location.href === originalURL &&
            world.fieldPosting === posting &&
            area.contains(element);
        let typed = false;

        async function commit(option: HTMLElement) {
            const text = option.innerText;
            const sourceId = source && option.dataset.value;
            if (source && !sourceId) {
                return false;
            }
            const flag = option.querySelector(".iti__flag")?.classList;
            const country = flag && Array.from(flag).find((c) => /^iti__[a-z]{2}$/.test(c));
            const dial = text.match(/\+\d+$/)?.[0];
            // Require the option handler to commit the value. The search
            // text alone cannot prove a selection, even for exact matches.
            if (typed && search === value && element instanceof HTMLInputElement) {
                inputValue(element, "");
            }
            if (lever) {
                option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            }
            if (option.isConnected && (!lever || !bound())) {
                option.click();
            }
            await wait(city ? 260 : 100);
            const ok = await verify(element, () => {
                if (sourceId) {
                    return (
                        location.href === originalURL &&
                        element.value === sourceId &&
                        key(selected(element)) === key(text)
                    );
                }
                if (city) {
                    return (
                        (!lever || !!bound()) &&
                        (equivalent(selected(element)) ||
                            (equivalent(element.value) && element.getAttribute("aria-expanded") !== "true"))
                    );
                }
                return (
                    key(selected(element)) === target ||
                    (!!country &&
                        !!dial &&
                        selected(element).trim() === dial &&
                        !!element.closest(".select__control")?.querySelector(".select__single-value ." + country)) ||
                    key(element.value) === target ||
                    (option.isConnected && option.matches("[aria-selected=true]") && key(text) === target)
                );
            });
            if (ok) {
                ids.delete(element);
                return true;
            }

            return false;
        }
        if (element.getAttribute("aria-expanded") !== "true") {
            element.focus({ preventScroll: true });
            if (!menuItems(element).length) {
                element.click();
            }
            if (element instanceof HTMLInputElement && !menuItems(element).length) {
                sendKey(element, "ArrowDown", 40);
            }
        }
        for (let i = 0; i < (city ? 60 : 24); i++) {
            if (
                typed &&
                element.matches(":disabled,[aria-disabled=true]") &&
                element.isConnected &&
                ids.get(element) === identity &&
                location.href === originalURL &&
                area.contains(element)
            ) {
                await wait(80);
                continue;
            }
            if (!valid() || (element instanceof HTMLInputElement && element.value !== (typed ? search : ""))) {
                break;
            }
            const options = menuItems(element).filter((item) =>
                source ? channel(item.innerText) === channel(value) : equivalent(item.innerText),
            );
            if (options.length > 1) {
                break;
            }
            if (options.length === 1) {
                const option = options[0];
                if (!option) {
                    return false;
                }

                if (await commit(option)) {
                    return true;
                }
                break;
            }
            if (
                i === 3 &&
                element instanceof HTMLInputElement &&
                !element.value &&
                (city || !menuItems(element).length)
            ) {
                await typeSearch(element, search, lever, valid);
                typed = true;
            }
            await wait(80);
        }
        // A pending lookup can temporarily disable the input. Remove only
        // this search, never a replacement control or an applicant's edit.
        if (
            typed &&
            element.isConnected &&
            area.contains(element) &&
            location.href === originalURL &&
            element instanceof HTMLInputElement &&
            element.value === search &&
            !selected(element)
        ) {
            inputValue(element, "");
            element.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (element.isConnected && area.contains(element) && location.href === originalURL) {
            sendKey(element, "Escape", 27);
            element.blur();
            rejected.add(element);
            element.addEventListener("input", () => rejected.delete(element), { once: true });
        }
        return false;
    };
}
