/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Fill
 */

import type { ControlRuntime } from "./runtime.ts";
import type { InspectedControl } from "./describe.ts";
import type { createMenuWriter } from "./menu-write.ts";
import type { Operation } from "./operation.ts";

export async function fillControl(
    runtime: ControlRuntime,
    choose: ReturnType<typeof createMenuWriter>,
    control: InspectedControl,
    operation: Extract<Operation, { action: "fill" }>,
) {
    const {
        world,
        ids,
        verify,
        rejected,
        inputValue,
        labelOf,
        visible,
        posting,
        area,
        notify,
        wait,
        platform,
        available,
    } = runtime;
    const { element, siteOnly, radios, custom, toggle, label, radioText, limit, kind } = control;
    if (siteOnly) {
        return false;
    }
    world.watch?.delete(element);
    for (const radio of radios) {
        world.watch?.delete(radio);
    }
    if (custom) {
        return choose(element, operation.value, label);
    }
    if (toggle && element instanceof HTMLInputElement) {
        let matches: HTMLInputElement[];
        if (radios.length) {
            matches = radios.filter((r) => radioText(r) === operation.value);
        } else if (operation.value === "Yes") {
            matches = [element];
        } else {
            matches = [];
        }
        const match = matches[0];
        if (matches.length !== 1 || !match) {
            return false;
        }
        ids.delete(element);
        match.click();
        return verify(element, () => match.checked);
    }
    if (element instanceof HTMLSelectElement) {
        const matches = Array.from(element.options).filter(
            (o) => !o.matches(":disabled") && !o.hidden && o.value && o.label.trim() === operation.value,
        );
        if (matches.length !== 1) {
            return false;
        }
        element.selectedIndex = matches[0]!.index;
    } else {
        if (limit !== undefined && operation.value.length > limit) {
            return false;
        }
        if (kind !== "textarea" && /[\r\n]/.test(operation.value)) {
            return false;
        }
        if (element instanceof HTMLButtonElement) {
            return false;
        }
        inputValue(element, operation.value);
        if (!element.validity.valid || element.value !== operation.value) {
            inputValue(element, "");
            rejected.add(element);
            return false;
        }
    }

    function watchAnswer(node: HTMLTextAreaElement | HTMLInputElement, capture: NonNullable<typeof operation.capture>) {
        const watched = (world.watchedAnswers ??= new WeakMap());
        watched.get(node)?.abort();
        const controller = new AbortController();
        watched.set(node, controller);

        const original = labelOf(node);
        node.addEventListener(
            "input",
            (event) => {
                if (
                    !event.isTrusted ||
                    labelOf(node) !== original ||
                    !node.matches("textarea,input[type=text],input:not([type])") ||
                    !visible(node) ||
                    world.fieldPosting !== posting ||
                    !area.contains(node)
                ) {
                    return;
                }
                const changes = (world.answerChanges ??= new Map());
                changes.set(capture.question, { ...capture, answer: node.value.slice(0, 5000) });
            },
            { signal: controller.signal },
        );
    }
    if (operation.capture && (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement)) {
        watchAnswer(element, operation.capture);
    }
    const url = location.href;
    const originalLabel = labelOf(element);
    notify(element);
    const value = operation.value;
    await wait(75);
    let current = element;
    // Workday remounts controlled text inputs on change. A replacement
    // may confirm an existing write, never authorize a second one.
    if (location.href !== url || world.fieldPosting !== posting) {
        return false;
    }
    if (
        !element.isConnected &&
        platform === "Workday" &&
        element instanceof HTMLInputElement &&
        element.id &&
        element.name
    ) {
        const replacements = area.querySelectorAll("#" + CSS.escape(element.id));
        const node = replacements[0];
        if (
            replacements.length !== 1 ||
            !(node instanceof HTMLInputElement) ||
            node.name !== element.name ||
            node.type !== element.type ||
            labelOf(node) !== originalLabel ||
            !available(node)
        ) {
            return false;
        }
        current = node;
    }
    return verify(
        current,
        () =>
            current instanceof HTMLSelectElement
                ? current.selectedOptions[0]?.label.trim() === value
                : current.value === value ||
                  (kind === "tel" &&
                      /^[+\d() .-]+$/.test(value) &&
                      /^[+\d() .-]+$/.test(current.value) &&
                      current.value.replace(/[() .-]/g, "") === value.replace(/[() .-]/g, "")),
        0,
    );
}
