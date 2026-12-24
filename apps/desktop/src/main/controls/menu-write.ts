/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Menu Write
 */

import type { optionPlan } from "@get-hired/career-application";
import type { Control, ControlRuntime } from "./runtime.ts";
import type { createMenus } from "./menus.ts";
import type { findCandidate } from "./candidates.ts";
import type { selectionReceipt } from "./receipt.ts";
import type { ControlInteraction } from "./operation.ts";
import type { MenuDecision, MenuSample } from "@get-hired/agent-assistant/service";

export function createMenuWriter(
    runtime: ControlRuntime,
    menus: ReturnType<typeof createMenus>,
    normalize: (value: string) => string,
    plan: typeof optionPlan,
    find: typeof findCandidate,
    receipt: typeof selectionReceipt,
) {
    const { area, available, ids, wait, world, posting, inputValue, rejected, issues, labelOf } = runtime;
    const { values, workdaySource, menuItems, popup, searchInput, text } = menus;

    function sendKey(target: Element, key: string, keyCode: number) {
        const init = { key, keyCode, bubbles: true };
        target.dispatchEvent(new KeyboardEvent("keydown", init));
    }

    return async function* choose(element: Control, value: string, label: string): ControlInteraction["iterator"] {
        const originalURL = location.href;
        const identity = ids.get(element);
        const name = labelOf(element);
        const prior = values(element);
        const lever = menus.lever(element);
        const source = workdaySource(element);
        const channel = (s: string) => (source ? s.replace(/^Job advertisement\s+-\s+/i, "") : s);
        const { queries, matches } = plan(label, channel(value), normalize);
        const exact = (s: string) => matches(channel(s));
        let match = exact;
        if (prior.some(match) || !identity || (lever && menus.hidden(element)?.value)) {
            return false;
        }
        let deadline = performance.now() + 5800;
        let input: HTMLInputElement | undefined;
        let query = "";
        let interrupted = false;
        const active = () => !interrupted;
        let attempted = false;
        const events = new AbortController();
        function takeOver(event: Event) {
            if (event.isTrusted) {
                interrupted = true;
            }
        }
        for (const event of ["beforeinput", "pointerdown", "keydown"]) {
            document.addEventListener(event, takeOver, { capture: true, signal: events.signal });
        }
        const same = () =>
            active() &&
            element.isConnected &&
            area.contains(element) &&
            location.href === originalURL &&
            world.fieldPosting === posting &&
            ids.get(element) === identity &&
            labelOf(element) === name;
        const busy = () => menus.busy(element);
        const valid = () =>
            same() &&
            available(element) &&
            !busy() &&
            performance.now() < deadline &&
            (!input || (input === searchInput(element) && input.value === query && available(input))) &&
            JSON.stringify(values(element)) === JSON.stringify(prior);
        let problem = "";
        const fail = (message: string) => {
            problem = message;
            return false;
        };

        async function settle(timeout = 1000) {
            const stable = await menus.settle(
                element,
                Math.min(deadline - performance.now(), timeout),
                () => same() && (!input || input.value === query),
                query ? 140 : 75,
                query ? match : undefined,
            );
            return stable && valid();
        }

        async function* search(target: HTMLInputElement, phrase: string) {
            // Lever listens for individual keys. Every character is a new
            // write, so yield before touching the field again.
            const parts = lever ? Array.from(phrase) : [phrase];
            for (const [index, part] of parts.entries()) {
                yield;
                if (!valid() || target !== searchInput(element)) {
                    return false;
                }
                const key = { bubbles: true, key: part, keyCode: part.toUpperCase().charCodeAt(0) };
                if (lever) {
                    target.dispatchEvent(new KeyboardEvent("keydown", key));
                    if (!valid()) {
                        return false;
                    }
                }
                query = index ? query + part : part;
                inputValue(target, query);
                target.dispatchEvent(new InputEvent("input", { bubbles: true, data: part, inputType: "insertText" }));
                if (lever) {
                    target.dispatchEvent(new KeyboardEvent("keyup", key));
                    await wait(24);
                }
            }
            return true;
        }

        // A decision can select only the row observed before the pause. A
        // different search or a late response still needs a full exact match.
        let unchanged = () => true;
        async function* recover(
            moreQueries = false,
        ): AsyncGenerator<void | MenuSample, HTMLElement | string | undefined, MenuDecision | undefined> {
            const scope = popup(element);
            if (
                !scope ||
                !valid() ||
                menus.virtual(element) ||
                scope.matches("[role=tree],[aria-multiselectable=true]")
            ) {
                return;
            }
            const rows = menuItems(element);
            const labels = rows.map(text);
            if (rows.length > 30 || labels.some((s) => s.length > 160 || exact(s))) {
                return;
            }
            const keys = rows.map((item) => item.dataset.value);
            const start = performance.now();
            const decision = yield { labels, searchable: !!input, moreQueries };
            deadline += Math.min(performance.now() - start, 12000);
            const current = menuItems(element);
            if (!valid() || scope !== popup(element)) {
                return "The list changed. Review this field.";
            }
            if (!decision) {
                return;
            }
            if (decision.action === "request_review") {
                return "Check the choices on the site.";
            }
            if (decision.action === "select_option") {
                const row = rows[decision.index];
                unchanged = () => {
                    const live = menuItems(element);
                    return (
                        live.length === rows.length &&
                        live.every(
                            (node, i) => node === rows[i] && text(node) === labels[i] && node.dataset.value === keys[i],
                        )
                    );
                };
                if (!row || !unchanged()) {
                    return "The list changed. Review this field.";
                }
                match = (s) => s === labels[decision.index];
                return row;
            }
            if (!input) {
                return;
            }
            if (decision.action === "refine_search" && !current.some((item) => exact(text(item)))) {
                if (queries.includes(decision.query)) {
                    return "Check the choices on the site.";
                }
                if (!(yield* search(input, decision.query))) {
                    return "The search changed. Review this field.";
                }
            }
            if (await settle(1400)) {
                return yield* find(menus, element, exact, valid, settle);
            }
            return "No verified match. Choose an option on the site.";
        }

        try {
            if (element.getAttribute("aria-expanded") !== "true") {
                element.focus({ preventScroll: true });
                if (!menuItems(element).length && same()) {
                    element.click();
                }
                if (element instanceof HTMLInputElement && !menuItems(element).length && same()) {
                    sendKey(element, "ArrowDown", 40);
                }
            }
            // The portal mounts after an asynchronous lookup. Typing into
            // its temporary search box can invalidate the bound list.
            const opened = await settle(menus.studyWidget(element) ? 1600 : 280);
            input = searchInput(element);
            if ((input && input.value) || !same()) {
                return false;
            }
            let candidate: HTMLElement | string | undefined;
            const adaptive = runtime.operation.action === "fill" && runtime.operation.adaptive;
            if (opened && valid() && !(input && menus.virtual(element))) {
                candidate = yield* find(menus, element, match, valid, settle);
            }
            if (!candidate && input) {
                for (const [index, phrase] of queries.entries()) {
                    if (busy() && !(await settle()) && busy()) {
                        break;
                    }
                    if (!(yield* search(input, phrase))) {
                        return false;
                    }
                    if (await settle(queries.length === 1 ? 3200 : 1550)) {
                        candidate = yield* find(menus, element, match, valid, settle);
                    }
                    if (adaptive && !candidate && valid()) {
                        candidate = yield* recover(index < queries.length - 1);
                    }
                    if (candidate || !valid()) {
                        break;
                    }
                }
            } else if (!candidate && !opened && (await settle(1600))) {
                candidate = yield* find(menus, element, match, valid, settle);
            }
            if (adaptive && !input && !candidate && valid()) {
                candidate = yield* recover();
            }
            if (typeof candidate === "string") {
                return fail(candidate);
            }
            if (!candidate) {
                return fail(
                    busy()
                        ? "The list is still loading. Try again."
                        : "No verified match. Choose an option on the site.",
                );
            }
            const option = candidate;
            const expected = text(option);
            const key = option.dataset.value;
            const scope = popup(element);
            yield;
            const current = menuItems(element).filter(
                (item) => !item.matches("[role=treeitem][aria-expanded]") && (match(text(item)) || exact(text(item))),
            );
            if (
                !valid() ||
                popup(element) !== scope ||
                !unchanged() ||
                current.length !== 1 ||
                current[0] !== option ||
                text(option) !== expected ||
                option.dataset.value !== key ||
                // Autocomplete lists may highlight the first search hit with
                // aria-selected. Only a new, owned single-choice search can
                // accept that highlight, still requiring a retained receipt.
                (option.matches("[aria-selected=true]") &&
                    !(
                        input === element &&
                        query &&
                        !prior.length &&
                        scope?.id &&
                        element.getAttribute("aria-controls") === scope.id &&
                        element.getAttribute("aria-expanded") === "true" &&
                        !scope.matches("[aria-multiselectable=true]") &&
                        scope.querySelectorAll("[aria-selected=true]").length === 1
                    ))
            ) {
                return fail("The list changed. Review this field.");
            }
            const read = receipt(runtime, menus, element, option, match, prior);
            if (!read) {
                return fail("Check the selected option on the site.");
            }
            // A transient search string cannot serve as a selection receipt.
            if (input && query && (match(query) || exact(query))) {
                inputValue(input, "");
                query = "";
            }
            attempted = true;
            if (lever) {
                option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            }
            if (option.isConnected && (!lever || !menus.hidden(element)?.value)) {
                const study = scope && menus.studyList(element) === scope ? menus.studyOption(option) : undefined;
                (study ?? option).click();
            }
            // Read after the handler and again after rendering. A rollback or
            // a replacement must never result in a second click.
            const until = performance.now() + 1200;
            while (active() && performance.now() < until) {
                await wait(55);
                const seen = read();
                if (seen) {
                    await wait(180);
                    if (active() && read() === seen) {
                        menus.remember(seen, expected);
                        issues.delete(seen);
                        rejected.delete(seen);
                        ids.delete(element);
                        return true;
                    }
                    break;
                }
                if (element.matches("[aria-invalid=true]")) {
                    break;
                }
            }
            return fail("The site did not retain the choice. Check this field.");
        } finally {
            events.abort();
            if (!attempted && same()) {
                if (
                    input &&
                    query &&
                    input.value === query &&
                    searchInput(element) === input &&
                    JSON.stringify(values(element)) === JSON.stringify(prior)
                ) {
                    inputValue(input, "");
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                }
                if (same() && (!input || !input.value) && element.getAttribute("aria-expanded") === "true") {
                    sendKey(element, "Escape", 27);
                }
            }
            if (problem && same()) {
                rejected.add(element);
                issues.set(element, problem);
                element.addEventListener(
                    "input",
                    () => {
                        issues.delete(element);
                        rejected.delete(element);
                    },
                    { once: true },
                );
            }
        }
    };
}
