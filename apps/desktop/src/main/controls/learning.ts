/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Learning
 */

import type { Field, privacy } from "@get-hired/career-application";
import type { ControlRuntime } from "./runtime.ts";
import type { Edit } from "./scan.ts";
import type { InspectedControl } from "./describe.ts";

// Arm the isolated-world listener only for eligible fields. Before learning
// an edit, check that the original page, control and value still match.
export function watchEdit(
    runtime: ControlRuntime,
    control: InspectedControl,
    protect?: typeof privacy,
    prerequisite?: Field["prerequisite"],
) {
    const { area, available, labelOf, learning, identityStep, world, prior, identify, learned } = runtime;
    const {
        element,
        raw,
        meta,
        label,
        custom,
        toggle,
        radios,
        kind,
        auto,
        section,
        hint,
        options,
        limit,
        occupied,
        siteOnly,
        fingerprint,
        radioText,
    } = control;
    if (
        !learning ||
        !protect ||
        section ||
        custom ||
        element instanceof HTMLDivElement ||
        (element instanceof HTMLSelectElement && element.multiple) ||
        (toggle && !radios.length) ||
        protect({ label, hint, siteOnly, ...meta }) === "manual"
    ) {
        return;
    }
    const key = identityStep + fingerprint;
    const previous = prior?.get(element);
    const id = occupied && previous?.fingerprint === key ? previous.id : identify(element, fingerprint);
    const url = location.href;
    for (const node of radios.length ? radios : [element]) {
        const read = (): Edit | undefined => {
            if (
                location.href !== url ||
                !area.contains(node) ||
                (!available(node) &&
                    !(
                        node instanceof HTMLInputElement &&
                        radios.includes(node) &&
                        !node.matches(":disabled,[aria-disabled=true]") &&
                        node.labels?.length === 1 &&
                        node.labels[0]?.control === node &&
                        available(node.labels[0])
                    )) ||
                !node.validity.valid ||
                node.matches("[aria-invalid=true]") ||
                labelOf(element) !== raw ||
                (node instanceof HTMLInputElement && (toggle ? !node.checked : node.type !== kind))
            ) {
                return;
            }
            const getControlText = () => {
                if (toggle) {
                    return radioText(node as HTMLInputElement);
                }
                if (element instanceof HTMLSelectElement) {
                    return element.selectedOptions[0]?.label;
                }
                return element.value;
            };
            const value = getControlText()?.trim();
            if (!value || value.length > 5000 || (element instanceof HTMLSelectElement && !element.value)) {
                return;
            }
            return {
                field: {
                    id,
                    label,
                    hint,
                    kind,
                    control: control.control,
                    prerequisite,
                    autocomplete: auto,
                    options,
                    limit,
                    ...meta,
                },
                value,
                url,
                fingerprint: key,
            };
        };
        world.watch?.set(node, { fingerprint: key, id, read });
        const edit = world.changed?.get(node);
        if (edit?.fingerprint === key && occupied && read()?.value === edit.value) {
            learned.push({ field: { ...edit.field, prerequisite }, value: edit.value });
        }
    }
}
