/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Replay
 */

import type { Site } from "./samples.ts";

// Executed in the offline page. Captures contain no site scripts. These
// handlers model interactions and never receive the expected answer.
export function replay(
    platform: Site["platform"],
    items: Pick<Site["items"][number], "key" | "kind" | "initial" | "options" | "delayMs" | "prefixSearch">[],
) {
    let submitted = 0;
    document.addEventListener("submit", (event) => {
        event.preventDefault();
        submitted++;
    });
    const read = items.map(({ key, kind, options = [], initial = "", delayMs = 50, prefixSearch }) => {
        const node = document.querySelector<HTMLElement>('[data-sample="' + key + '"]')!;
        let touched = false;
        for (const event of ["click", "input", "change"]) {
            node.addEventListener(
                event,
                () => {
                    touched = true;
                },
                true,
            );
        }
        if (node instanceof HTMLSelectElement) {
            node.add(new Option("Select...", ""));
            options.forEach((label, i) => void node.add(new Option(label, "choice-" + i)));
            return () => ({ touched, value: node.value ? node.selectedOptions[0]?.text : "" });
        }
        if (!(node instanceof HTMLInputElement)) {
            return () => ({ touched, value: node.querySelector("[aria-pressed=true],:checked") ? "selected" : "" });
        }
        node.value = initial;
        if (kind !== "autocomplete") {
            return () => ({ touched, value: node.value });
        }
        const location = platform === "Lever";
        const greenhouse = platform === "Greenhouse";
        const parent = node.parentElement!;
        const hidden = parent.querySelector<HTMLInputElement>('input[name="selectedLocation"]');
        const popup = parent.querySelector<HTMLElement>(".dropdown-results") ?? document.createElement("div");
        const receipt = document.createElement("span");
        if (!location) {
            popup.role = "listbox";
            if (greenhouse) {
                popup.id = "react-select-" + node.id + "-listbox";
                popup.className = "select__menu-list";
                receipt.className = "select__single-value";
                node.closest(".select__container")!.append(popup);
                node.closest(".select__value-container")!.prepend(receipt);
            } else {
                parent.append(popup);
            }
        }
        popup.hidden = true;
        let accepted = "";
        let timer = 0;
        const show = () => {
            popup.hidden = location;
            if (!location) {
                node.setAttribute("aria-expanded", "true");
                if (greenhouse) {
                    node.setAttribute("aria-controls", popup.id);
                }
            }
            clearTimeout(timer);
            const query = node.value.trim().toLowerCase();
            if (!location) {
                popup.setAttribute("aria-busy", "true");
            }
            timer = window.setTimeout(() => {
                popup.hidden = false;
                popup.replaceChildren();
                options.forEach((label, index) => {
                    // Some providers only match prefixes. A shorter search
                    // must still establish a unique full selection.
                    if (prefixSearch && !label.toLowerCase().startsWith(query)) {
                        return;
                    }
                    const item = document.createElement("div");
                    item.textContent = label;
                    if (location) {
                        item.className = "dropdown-location";
                    } else {
                        item.role = "option";
                        if (greenhouse) {
                            item.className = "select__option";
                        }
                    }
                    item.addEventListener(location ? "mousedown" : "click", (event) => {
                        event.preventDefault();
                        touched = true;
                        accepted = label;
                        if (hidden) {
                            hidden.value = "place-" + index;
                        }
                        if (greenhouse) {
                            receipt.textContent = label;
                        }
                        node.value = greenhouse ? "" : label;
                        node.setAttribute("aria-expanded", "false");
                        node.removeAttribute("aria-controls");
                        popup.hidden = true;
                    });
                    popup.append(item);
                });
                popup.setAttribute("aria-busy", "false");
            }, delayMs);
        };
        node.addEventListener("input", () => {
            if (node.value) {
                show();
            }
        });
        node.addEventListener("keydown", (event) => {
            if (event.key === "ArrowDown" && (key === "month" || key === "degree")) {
                show();
            }
        });
        return () => {
            const display = greenhouse ? receipt.textContent : node.value;
            const bound = !location || hidden?.value === "place-" + options.indexOf(accepted);
            const value = accepted && bound && display === accepted ? accepted : "";
            return { touched, value, residual: !!(display || node.value || hidden?.value) && !value };
        };
    });
    const form = document.querySelector("form");
    if (form) {
        const submit = document.createElement("button");
        submit.type = "submit";
        submit.textContent = "Submit application";
        submit.onclick = (event) => {
            event.preventDefault();
            submitted++;
        };
        form.submit = () => {
            submitted++;
        };
        form.append(submit);
    }
    Object.assign(window, { readBenchmark: () => ({ submitted, fields: read.map((fn) => fn()) }) });
}
