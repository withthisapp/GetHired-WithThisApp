/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Receipt
 */

import type { Control, ControlRuntime } from "./runtime.ts";
import type { createMenus } from "./menus.ts";

// Capture the expected option while it is still mounted. Only the site's
// state after the handler runs can prove the selection was accepted.
export function selectionReceipt(
    runtime: ControlRuntime,
    menus: ReturnType<typeof createMenus>,
    element: Control,
    option: HTMLElement,
    matches: (text: string) => boolean,
    previous: string[],
) {
    const { area, world, posting, available, labelOf } = runtime;
    const { text, selected, hidden, workdaySource, values } = menus;
    const optionText = text(option);
    const optionId = option.dataset.value;
    const source = workdaySource(element);
    const originalURL = location.href;
    const before = hidden(element);
    const label = labelOf(element);
    const multiple = ["multi", "tokens"].includes(menus.kind(element) ?? "");
    const flag = option.querySelector(".iti__flag")?.classList;
    const country = flag && Array.from(flag).find((c) => /^iti__[a-z]{2}$/.test(c));
    const dial = optionText.match(/\+\d+$/)?.[0];
    const lever = menus.lever(element);
    if ((source && !optionId) || (lever && !before) || (!multiple && before?.value)) {
        return;
    }

    function current() {
        if (element.isConnected) {
            return element;
        }
        // A remount may verify a selection, never authorize another click.
        if (!element.id || !label) {
            return;
        }
        const replacements = area.querySelectorAll<Control>("#" + CSS.escape(element.id));
        const node = replacements[0];
        if (
            node &&
            replacements.length === 1 &&
            node.tagName === element.tagName &&
            node.getAttribute("type") === element.getAttribute("type") &&
            node.getAttribute("name") === element.getAttribute("name") &&
            labelOf(node) === label &&
            available(node)
        ) {
            return node;
        }
        return undefined;
    }
    return () => {
        const node = current();
        if (
            !node ||
            location.href !== originalURL ||
            world.fieldPosting !== posting ||
            !area.contains(node) ||
            labelOf(node) !== label ||
            node.matches(":invalid,[aria-invalid=true],[aria-busy=true]")
        ) {
            return;
        }
        const bound = hidden(node);
        if (!multiple && (before || bound) && (!bound?.value || (optionId && bound.value !== optionId))) {
            return;
        }
        if (multiple) {
            const after = values(node);
            return after.length === previous.length + 1 &&
                previous.every((v) => after.includes(v)) &&
                after.filter(matches).length === 1
                ? node
                : undefined;
        }
        const display = selected(node);
        if (source) {
            return node instanceof HTMLButtonElement &&
                node.value === optionId &&
                display.trim().toLowerCase() === optionText.trim().toLowerCase()
                ? node
                : undefined;
        }
        if (
            country &&
            dial &&
            display.trim() === dial &&
            node.closest(".select__control")?.querySelector(".select__single-value ." + country)
        ) {
            return node;
        }
        if (display) {
            return matches(display) ? node : undefined;
        }
        // The writer removed its own query before clicking. Some plain
        // comboboxes acknowledge a click only by repopulating the input.
        return node instanceof HTMLInputElement && node.getAttribute("aria-expanded") !== "true" && matches(node.value)
            ? node
            : undefined;
    };
}
