/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Fill
 */

import type { ControlRuntime } from "./runtime.ts";
import type { InspectedControl } from "./describe.ts";
import type { ControlInteraction, Operation } from "./operation.ts";

// The work-history date editor commits on keyboard navigation. Yield
// before each digit so a cancellation or a lost target stops the write.
export async function* fillWorkDate(
    runtime: ControlRuntime,
    element: HTMLInputElement,
    value: string,
): ControlInteraction["iterator"] {
    const part = runtime.workDate(element);
    if (
        !part ||
        part.value ||
        window !== window.top ||
        !(part.month ? /^(0[1-9]|1[0-2])$/ : /^[1-9]\d{3}$/).test(value)
    ) {
        return false;
    }
    runtime.world.watch?.delete(element);
    element.focus({ preventScroll: true });
    if (runtime.workDate(element)?.value) {
        return false;
    }
    const stillHere = () =>
        document.activeElement === element &&
        runtime.area.contains(element) &&
        runtime.workDate(element)?.label === part.label;
    for (const dateKey of value) {
        if (!stillHere()) {
            break;
        }
        yield { dateKey };
        await runtime.wait(65);
    }
    if (stillHere() && Number(runtime.workDate(element)?.value) === Number(value)) {
        yield { dateKey: "Tab" };
    }
    const ok = await runtime.verify(
        element,
        () =>
            Number(element.value) === Number(value) && Number(element.getAttribute("aria-valuetext")) === Number(value),
        160,
    );
    if (ok) {
        runtime.ids.delete(element);
    }
    return ok;
}

export async function fillControl(
    runtime: ControlRuntime,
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
    const { element, siteOnly, radios, custom, toggle, radioText, limit, kind } = control;
    if (siteOnly || custom || element instanceof HTMLDivElement) {
        return false;
    }
    world.watch?.delete(element);
    for (const radio of radios) {
        world.watch?.delete(radio);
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
        return verify(
            element,
            () => match.isConnected && match.checked && radios.every((r) => r === match || !r.checked),
        );
    }
    const roleDescription =
        runtime.workdayStep &&
        element instanceof HTMLTextAreaElement &&
        /^workExperience-\d+--roleDescription$/.test(element.id);
    const previous =
        element instanceof HTMLSelectElement && element.multiple ? Array.from(element.selectedOptions) : [];
    let value = operation.value;
    if (element instanceof HTMLSelectElement) {
        const matches = Array.from(element.options).filter(
            (o) => !o.matches(":disabled") && !o.hidden && o.value && o.label.trim() === operation.value,
        );
        if (matches.length !== 1) {
            return false;
        }
        const option = matches[0]!;
        if (element.multiple) {
            if (option.selected) {
                return false;
            }
            option.selected = true;
        } else {
            element.selectedIndex = option.index;
        }
    } else {
        if (control.control === "date" && element.type === "text") {
            const format = element.getAttribute("placeholder")?.toUpperCase();
            if (format === "MM/DD/YYYY" || format === "DD/MM/YYYY") {
                const [year, month, day] = value.split("-");
                value = (format.startsWith("MM") ? [month, day, year] : [day, month, year]).join("/");
            }
        }
        if (limit !== undefined && operation.value.length > limit) {
            return false;
        }
        if (kind !== "textarea" && /[\r\n]/.test(operation.value)) {
            return false;
        }
        if (element instanceof HTMLButtonElement) {
            return false;
        }
        // Workday commits a role description on blur. Assigning the DOM
        // value alone leaves it visible but absent from the saved history.
        if (roleDescription) {
            element.focus({ preventScroll: true });
            if (document.activeElement !== element || !area.contains(element) || element.value) {
                return false;
            }
        }
        inputValue(element, value);
        if (!element.validity.valid || element.value !== value) {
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
    if (roleDescription && document.activeElement === element) {
        element.blur();
    }
    await wait(control.control === "date" || element instanceof HTMLSelectElement ? 160 : 75);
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
                ? current.selectedOptions.length === previous.length + 1 &&
                  previous.every((old) => current.contains(old) && old.selected) &&
                  Array.from(current.selectedOptions).some((selected) => selected.label.trim() === value)
                : current.value === value ||
                  (kind === "tel" &&
                      /^[+\d() .-]+$/.test(value) &&
                      /^[+\d() .-]+$/.test(current.value) &&
                      current.value.replace(/[() .-]/g, "") === value.replace(/[() .-]/g, "")),
        0,
    );
}
