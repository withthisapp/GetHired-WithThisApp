/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Menus
 */

import type { Field } from "@get-hired/career-application";
import type { Control, ControlRuntime } from "./runtime.ts";
import type { controlAdapters } from "./adapters.ts";

export function createMenus(runtime: ControlRuntime, adapters: ReturnType<typeof controlAdapters>) {
    const { available, visible } = runtime;
    const list = "[role=listbox],[role=tree]";
    const options =
        "[role=option],[role=treeitem],.dropdown-results > *,.select__option,[data-automation-id=promptOption],.location-result";
    const tokens = "[data-token-input],.token-input,.tags-input";
    const multi = "[aria-multiselectable=true],[data-multi=true],[data-multi=''],.select__value-container--is-multi";
    const chips = ".select__multi-value,[class*='-multiValue'],[data-token],[data-chip]";
    const labels =
        ".select__single-value,[class*='-singleValue'],[data-automation-id=selectedItem],[data-selected-item]," + chips;
    const { widgets, source: workdaySource, calendar, lever } = adapters;
    const editable = "input:is([type=text],[type=search],:not([type]))";
    const trigger = "[role=combobox],[aria-haspopup=listbox],[aria-haspopup=tree]";

    function owner(element: Control) {
        return element.closest<HTMLElement>("[role=combobox]") ?? element;
    }

    // Scope implicit associations to one widget. Never borrow another field's
    // popup or selected label merely because it is the only one on the page.
    function container(element: Control) {
        const root = owner(element);
        const scope = element.closest(widgets + "," + tokens) ?? (root === element ? element.parentElement : root);
        if (!scope || scope.matches("body,html,main,form")) {
            return;
        }
        const other = Array.from(scope.querySelectorAll(trigger + "," + editable)).some(
            (node) => !root.contains(node) && !node.contains(element) && !node.closest(list),
        );
        return other ? undefined : scope;
    }

    function referenced(id: string) {
        const matches = document.querySelectorAll<HTMLElement>("#" + CSS.escape(id));
        return matches.length === 1 ? matches[0] : undefined;
    }

    function popup(element: Control, readClosed = false) {
        const root = owner(element);
        const attribute = (name: string) => element.getAttribute(name) || root.getAttribute(name);
        const ids = (attribute("aria-controls") || attribute("aria-owns"))?.trim();
        const strict = workdaySource(element) || adapters.questionnaire(element);
        if (readClosed && (!ids || attribute("aria-expanded") !== "false")) {
            return;
        }
        if (!readClosed && strict && (!ids || attribute("aria-expanded") !== "true")) {
            return;
        }
        if (ids) {
            const matches = ids
                .split(/\s+/)
                .map(referenced)
                .filter(
                    (node) =>
                        node &&
                        !node.contains(root) &&
                        (readClosed || visible(node)) &&
                        (calendar(element)
                            ? node.matches("[role=dialog]")
                            : node.matches(list) || (!strict && node.querySelector(list + "," + options))),
                );
            const target = matches[0];
            if (!target || matches.length !== 1) {
                return;
            }
            const id = CSS.escape(target.id);
            const shared = Array.from(
                document.querySelectorAll("[aria-controls~=" + id + "],[aria-owns~=" + id + "]"),
            ).some((node) => node !== root && !root.contains(node) && !target.contains(node));
            return shared ? undefined : target;
        }
        const active = attribute("aria-activedescendant");
        const scope = container(element);
        if (!active && !scope) {
            return;
        }
        let target: HTMLElement | null | undefined;
        if (active) {
            target = referenced(active)?.closest<HTMLElement>(list);
        } else if (scope) {
            const selector = lever(element) ? ".dropdown-results" : list;
            const nearby = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(visible);
            if (!nearby.length) {
                nearby.push(
                    ...Array.from(scope.querySelectorAll<HTMLElement>(".select__menu,.location-results")).filter(
                        visible,
                    ),
                );
            }
            if (nearby.length !== 1 || (!scope.matches(widgets + "," + tokens) && nearby[0]?.parentElement !== scope)) {
                return;
            }
            target = nearby[0];
        }
        if (!target || !visible(target)) {
            return;
        }
        if (target.id) {
            const id = CSS.escape(target.id);
            if (document.querySelector("[aria-controls~=" + id + "],[aria-owns~=" + id + "]")) {
                return;
            }
        }
        return target;
    }

    function searchInput(element: Control) {
        if (calendar(element)) {
            return;
        }
        if (element instanceof HTMLInputElement && element.matches(editable)) {
            return element;
        }
        const inputs = Array.from(popup(element)?.querySelectorAll<HTMLInputElement>(editable) ?? []).filter(
            (input) => available(input) && !input.closest("[role=option],[role=treeitem]"),
        );
        return inputs.length === 1 ? inputs[0] : undefined;
    }

    function kind(element: Control): Field["control"] {
        if (calendar(element)) {
            return "date";
        }
        if (element instanceof HTMLSelectElement) {
            return element.multiple ? "multi" : "dropdown";
        }
        if (element instanceof HTMLInputElement) {
            if (
                element.type === "date" ||
                element.type === "month" ||
                (element.matches(editable) &&
                    element.matches("[aria-haspopup=dialog]") &&
                    /\bdate\b|\byyyy\b|\bdd\b/i.test(runtime.labelOf(element) + " " + element.placeholder))
            ) {
                return "date";
            }
            if (!element.matches(editable)) {
                return;
            }
            if (element.closest(tokens)) {
                return "tokens";
            }
            if (lever(element)) {
                return "autocomplete";
            }
        } else if (
            !(element instanceof HTMLDivElement) &&
            (!(element instanceof HTMLButtonElement) || element.type !== "button")
        ) {
            return;
        }
        const root = owner(element);
        if (
            !root.matches(trigger) &&
            !element.matches("[aria-autocomplete=list],[aria-autocomplete=both],.select__input") &&
            !element.closest("[data-automation-id=multiselectInputContainer]")
        ) {
            return;
        }
        const open = popup(element);
        if (element.closest(multi) || open?.matches(multi) || container(element)?.querySelector(chips)) {
            return "multi";
        }
        if (root.matches("[aria-haspopup=tree]") || open?.matches("[role=tree]")) {
            return "tree";
        }
        if (element instanceof HTMLButtonElement || element instanceof HTMLDivElement) {
            return "dropdown";
        }
        return element.matches("[aria-autocomplete=list],[aria-autocomplete=both]") ? "autocomplete" : "combobox";
    }

    function virtual(element: Control) {
        const scope = popup(element);
        return (
            !!scope &&
            (scope.matches("[data-virtual],[aria-setsize],[aria-rowcount],.ReactVirtualized__Grid") ||
                !!scope.querySelector("[aria-setsize],[aria-posinset],[data-virtual-index]"))
        );
    }

    function hidden(element: Control) {
        const scope = container(element);
        if (!scope) {
            return;
        }
        const names = [element.getAttribute("name") ?? "", element.id]
            .filter(Boolean)
            .map((s) => s.toLowerCase().replace(/[_-]/g, ""));
        const inputs = Array.from(scope.querySelectorAll<HTMLInputElement>("input[type=hidden]")).filter((input) => {
            if (lever(element)) {
                return input.name === "selectedLocation";
            }
            const name = (input.name || input.id).toLowerCase().replace(/[_-]/g, "");
            return names.some((key) => name === key || name === key + "id");
        });
        return inputs.length === 1 ? inputs[0] : undefined;
    }

    function text(node: HTMLElement) {
        if (node.matches("button[type=button][data-date]") && node.closest("[role=dialog]")) {
            return node.dataset.date ?? "";
        }
        const decoration = "button,[role=button],[role=group],[role=treeitem],[aria-hidden=true],[hidden],script,style";
        let label = node.getAttribute("aria-label");
        if (!label && node.querySelector(decoration)) {
            const copy = node.cloneNode(true) as HTMLElement;
            copy.querySelectorAll(decoration).forEach((child) => void child.remove());
            label = copy.textContent;
        }
        return (label ?? node.innerText).replace(/\s+/g, " ").trim();
    }

    // A successful option click may leave only the display text on a simple
    // combobox. That evidence belongs to this node and this step only.
    type Receipt = { ids: ControlRuntime["ids"]; step: string; label: string; value: string; text: string };
    const world = runtime.world as typeof runtime.world & { menuSelections?: WeakMap<Element, Receipt> };
    function remember(element: Control, label: string) {
        if (!(element instanceof HTMLInputElement) || !element.value || selected(element)) {
            return;
        }
        const receipts = (world.menuSelections ??= new WeakMap());
        const entry = {
            ids: runtime.ids,
            step: runtime.identityStep,
            label: runtime.labelOf(element),
            value: element.value,
            text: label,
        };
        receipts.set(element, entry);
        const clear = () => {
            if (receipts.get(element) === entry) {
                receipts.delete(element);
            }
        };
        element.addEventListener("input", clear, { once: true });
        element.addEventListener("change", clear, { once: true });
    }

    function values(element: Control): string[] {
        if (element instanceof HTMLSelectElement) {
            return Array.from(element.selectedOptions)
                .filter((o) => o.value)
                .map((o) => o.label.trim());
        }
        const scope = container(element);
        const selector = element.closest(tokens) ? labels + ",.token,.tag" : labels;
        const selectedLabels = Array.from(scope?.querySelectorAll<HTMLElement>(selector) ?? [])
            .filter((node) => visible(node) && !node.closest(list) && !node.parentElement?.closest(selector))
            .map(text)
            .filter(Boolean);
        const bound = hidden(element);
        if (bound && !bound.value) {
            return [];
        }
        if (selectedLabels.length) {
            return selectedLabels;
        }
        const value = element.getAttribute("aria-valuetext") || owner(element).getAttribute("aria-valuetext");
        if (value) {
            return [value.trim()];
        }
        // Open popups can use aria-selected for keyboard highlighting. Only
        // accept a retained selection on an explicitly closed, owned popup.
        const prompt = /^(?:(?:please )?(?:select|choose|search)(?:\s.*)?)?[.… ]*$/i;
        const closed = popup(element, true);
        if (closed) {
            const chosen = Array.from(
                closed.querySelectorAll<HTMLElement>(
                    "[role=option][aria-selected=true],[role=treeitem][aria-selected=true]",
                ),
            )
                .map(text)
                .filter((item) => !prompt.test(item));
            if (chosen.length === 1 || (chosen.length && closed.matches(multi))) {
                return chosen;
            }
        }
        if (element instanceof HTMLButtonElement || element instanceof HTMLDivElement) {
            if (calendar(element) && element instanceof HTMLButtonElement && element.value) {
                return [element.value];
            }
            const title = element.innerText.trim();
            return prompt.test(title) ? [] : [title];
        }
        if (bound?.value && element.value) {
            return [element.value];
        }
        const receipt = world.menuSelections?.get(element);
        if (
            receipt &&
            element.value &&
            receipt.value === element.value &&
            receipt.ids === runtime.ids &&
            receipt.step === runtime.identityStep &&
            receipt.label === runtime.labelOf(element)
        ) {
            return [receipt.text];
        }
        world.menuSelections?.delete(element);
        return [];
    }

    function selected(element: Control) {
        return values(element)[0] ?? "";
    }

    function menuItems(element: Control) {
        const scope = popup(element);
        if (!scope) {
            return [];
        }
        const selector = calendar(element) ? "button[type=button][data-date]" : options;
        return Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(
            (node) =>
                available(node) &&
                !node.closest("[aria-disabled=true]") &&
                !node.matches("input,label") &&
                (!node.closest("label") ||
                    (lever(element) &&
                        node.matches(".dropdown-location") &&
                        node.closest("label") === element.closest("label"))) &&
                !node.querySelector("a,button,input,label,[formaction]"),
        );
    }

    function busy(element: Control, scope = popup(element)) {
        const progress = "[aria-busy=true],[role=progressbar],.select__loading-indicator";
        return (
            element.matches(":disabled,[aria-disabled=true],[aria-busy=true]") ||
            !!scope?.matches("[aria-busy=true]") ||
            Array.from(scope?.querySelectorAll(progress) ?? []).some(visible) ||
            Array.from(container(element)?.querySelectorAll(".select__loading-indicator") ?? []).some(visible)
        );
    }

    // Observe the associated popup and recheck on a bounded timer for property
    // changes or a replacement outside the observed subtree.
    async function settle(
        element: Control,
        timeout: number,
        valid: () => boolean,
        quiet = 75,
        match?: (value: string) => boolean,
    ) {
        const end = performance.now() + timeout;
        let scope: HTMLElement | undefined;
        let signature = "";
        let since = performance.now();
        while (valid() && performance.now() < end) {
            const target = popup(element);
            const items = target && !busy(element, target) ? menuItems(element) : [];
            const next = items.length
                ? JSON.stringify(
                      items.map((item) => [
                          text(item),
                          item.dataset.value,
                          item.getAttribute("aria-posinset"),
                          item.getAttribute("aria-setsize"),
                      ]),
                  )
                : "";
            if (next && next === signature && target === scope && performance.now() - since >= quiet) {
                // Some providers keep old recommendations visible during a
                // search without marking the popup busy. Keep waiting for
                // a match unless the list needs traversal to reveal it.
                if (
                    !match ||
                    items.some((item) => match(text(item))) ||
                    virtual(element) ||
                    target?.matches("[role=tree]")
                ) {
                    return true;
                }
            }
            if (next !== signature || scope !== target) {
                signature = next;
                scope = target;
                since = performance.now();
            }
            await new Promise<void>((resolve) => {
                const finish = () => {
                    observer.disconnect();
                    window.clearTimeout(timer);
                    resolve();
                };
                const observer = new MutationObserver(finish);
                const timer = window.setTimeout(finish, Math.min(55, end - performance.now()));
                observer.observe(scope ?? element, {
                    childList: true,
                    attributes: true,
                    subtree: true,
                    characterData: true,
                });
            });
        }
        return false;
    }

    async function focus(element: Control) {
        const questionnaire = adapters.questionnaire(element);
        if (questionnaire || workdaySource(element)) {
            const url = location.href;
            const identity = runtime.ids.get(element);
            const valid = () =>
                element.isConnected &&
                runtime.area.contains(element) &&
                location.href === url &&
                runtime.world.fieldPosting === runtime.posting &&
                runtime.ids.get(element) === identity;
            const opened = element.getAttribute("aria-expanded") !== "true";
            if (opened) {
                element.click();
            }
            const ready = await settle(element, 1200, valid);
            if (!questionnaire) {
                return ready;
            }
            const choices = (ready ? menuItems(element) : []).map(text).filter((t) => t && t.length <= 500);
            if (opened && valid() && available(element) && element.getAttribute("aria-expanded") === "true") {
                element.click();
            }
            return choices.length <= 100 ? choices : [];
        }
        if (adapters.greenhouse(element) && element instanceof HTMLInputElement && !menuItems(element).length) {
            element.focus({ preventScroll: true });
            return document.activeElement === element && !element.value && available(element)
                ? location.href
                : undefined;
        }

        return undefined;
    }

    return {
        selected,
        values,
        remember,
        kind,
        popup,
        hidden,
        text,
        searchInput,
        virtual,
        busy,
        settle,
        menuItems,
        focus,
        workdaySource,
        lever,
    };
}
