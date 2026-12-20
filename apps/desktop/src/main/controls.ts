/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Controls
 */

import { optionPlan, type privacy } from "@get-hired/career-application";
import type { classifyPage } from "./context.ts";
import type { Operation } from "./controls/operation.ts";

import { createRuntime, type Control } from "./controls/runtime.ts";
import { beginScan } from "./controls/scan.ts";
import { createLabels } from "./controls/labels.ts";
import { createUpload } from "./controls/upload.ts";
import { createMenuWriter } from "./controls/menu-write.ts";
import { advanceMenu } from "./controls/interaction.ts";
import { controlAdapters } from "./controls/adapters.ts";
import { findCandidate } from "./controls/candidates.ts";
import { selectionReceipt } from "./controls/receipt.ts";
import { createMenus } from "./controls/menus.ts";
import { inspectGroups } from "./controls/groups.ts";
import { inspectStep } from "./controls/step.ts";
import { createFiles } from "./controls/files.ts";
import { createInspector } from "./controls/describe.ts";
import { watchEdit } from "./controls/learning.ts";
import { fillControl } from "./controls/fill.ts";

// Serialize the same named functions in both top-level and embedded forms.
const helpers = {
    controlAdapters,
    advanceMenu,
    optionPlan,
    findCandidate,
    selectionReceipt,
    beginScan,
    createLabels,
    createMenuWriter,
    createUpload,
    createRuntime,
    createMenus,
    inspectGroups,
    createFiles,
    inspectStep,
    createInspector,
    watchEdit,
    fillControl,
};
export const controlHelpers =
    "({" +
    Object.entries(helpers)
        .map(([name, fn]) => name + ":" + fn.toString())
        .join(",") +
    "})";

// Serialized into the isolated world. Keep DOM references, user edits and
// upload bytes out of the observer snapshot.
export async function inspectControls(
    operation: Operation,
    context: ReturnType<typeof classifyPage>,
    normalize: (value: string) => string,
    tools: typeof helpers,
    posting?: string,
    protect?: typeof privacy,
) {
    const runtime = tools.createRuntime(operation, context, tools, posting);
    if (operation.action === "resumeMenu") {
        return tools.advanceMenu(runtime);
    }

    const { area, platform, rejected, identify, visible, fields, count, labelOf, metadata, clean, ids, source } =
        runtime;
    const adapters = tools.controlAdapters(platform);
    const menus = tools.createMenus(runtime, adapters);
    const { selected } = menus;
    const files = tools.createFiles(runtime, tools.createUpload(runtime));
    const controls = Array.from(area.querySelectorAll<Control>(adapters.selector));

    const { describe, totals } = tools.createInspector(runtime, menus, controls, context.kind);
    const optionalPreference = (c: Element) =>
        platform === "Workday" &&
        c.matches(
            "input[type=checkbox]:is([name=preferredCheck][aria-required=false],[data-automation-id=phone-sms-opt-in]):not(:required):not([aria-required=true])",
        );
    const handled = new Set<Element>();
    const grouped = await tools.inspectGroups(runtime, handled);
    if (grouped !== undefined) {
        return grouped;
    }
    for (const element of controls) {
        if (handled.has(element) || optionalPreference(element)) {
            continue;
        }
        // Overlapping scans must not replace a live ID or count the query
        // as complete while the site is still resolving the selection.
        if (runtime.world.menu?.element === element) {
            const identity = ids.get(element);
            if (identity && fields.length < 100) {
                const raw = labelOf(element);
                fields.push({
                    id: identity.id,
                    label: clean(raw),
                    ...metadata(element, raw),
                    kind: "select",
                    custom: true,
                    siteOnly: true,
                    unverified: true,
                    options: [],
                    autocomplete: "",
                });
            }
            continue;
        }
        const greenMenu = adapters.greenhouse(element);
        if (
            greenMenu &&
            visible(element.closest(".select__control") ?? element) &&
            selected(element) &&
            menus.kind(element) !== "multi" &&
            menus.kind(element) !== "tokens" &&
            !element.matches("[aria-invalid=true]") &&
            !rejected.has(element)
        ) {
            count(metadata(element, labelOf(element)).required);
            continue;
        }
        if (
            (rejected.has(element) || (greenMenu && element.matches("[aria-invalid=true]"))) &&
            element.matches(":disabled,[aria-disabled=true]") &&
            visible(element.closest(".select__container") ?? element)
        ) {
            const raw = labelOf(element);
            if (fields.length < 100) {
                fields.push({
                    id: identify(element, "disabled" + raw),
                    label: clean(raw),
                    ...metadata(element, raw),
                    kind: "select",
                    siteOnly: true,
                    unverified: true,
                    options: [],
                    autocomplete: "",
                });
            }
            continue;
        }
        if (
            element.matches('[data-automation-id="beecatcher"]') ||
            ("form" in element ? element.form : element.closest("form"))?.querySelector('input[type="password"]') ||
            element.matches(":disabled,[aria-disabled=true]")
        ) {
            continue;
        }
        const raw = labelOf(element);
        const meta = metadata(element, raw);
        if (element instanceof HTMLInputElement && element.type === "file") {
            const attached = files.inspect(element, clean(raw), meta);
            if (attached !== undefined) {
                return attached;
            }
            continue;
        }

        // Styled acknowledgements can use an invisible input with a visible label.
        // Keep these on the site, including declarations too long for field matching.
        if (
            runtime.applying &&
            element instanceof HTMLInputElement &&
            element.type === "checkbox" &&
            meta.required &&
            !element.closest("[hidden],[inert],[aria-hidden=true]") &&
            (visible(element) || Array.from(element.labels ?? []).some(visible)) &&
            (!visible(element) || raw.length > 500)
        ) {
            if (element.checked && !element.matches("[aria-invalid=true]")) {
                count(true);
            } else if (fields.length < 100) {
                const label = clean(raw) || "Required acknowledgement";
                fields.push({
                    id: identify(element, JSON.stringify(["acknowledgement", raw])),
                    label: label.length > 90 ? label.slice(0, 90).replace(/\s+\S*$/, "") + "…" : label,
                    kind: "checkbox",
                    required: true,
                    siteOnly: true,
                    options: [],
                    autocomplete: "",
                });
            }
            continue;
        }
        const control = describe(element, raw, meta);
        if (!control) {
            continue;
        }
        tools.watchEdit(runtime, control, protect);
        const {
            occupied,
            invalid,
            fingerprint,
            siteOnly,
            custom,
            label,
            hint,
            kind,
            auto,
            options,
            section,
            row,
            limit,
        } = control;
        if (occupied && !invalid) {
            count(meta.required);
            if (!control.appendable) {
                ids.delete(element);
                continue;
            }
        }
        if (fields.length >= 100) {
            continue;
        }
        const id = identify(element, fingerprint);

        if (operation.action === "focusMenu" && id === operation.id && !siteOnly && custom) {
            const result = await menus.focus(element);
            if (result !== undefined) {
                return result;
            }
        }
        if (operation.action === "fill" && id === operation.id) {
            if (custom && !siteOnly) {
                const choose = tools.createMenuWriter(
                    runtime,
                    menus,
                    normalize,
                    tools.optionPlan,
                    tools.findCandidate,
                    tools.selectionReceipt,
                );
                return tools.advanceMenu(runtime, { element, iterator: choose(element, operation.value, label) });
            }
            return tools.fillControl(runtime, control, operation);
        }
        const phoneCountry = platform === "Greenhouse" && element.id === "country" && !!area.querySelector("#phone");
        fields.push({
            id,
            label,
            hint,
            kind,
            autocomplete: auto,
            options,
            section,
            row,
            limit,
            custom,
            control: control.control,
            virtual: control.virtual,
            appendable: control.appendable,
            issue: runtime.issues.get(element),
            questionnaire: platform === "Workday" && element.id.startsWith("primaryQuestionnaire--"),
            ...meta,
            required: control.appendable ? false : meta.required,
            siteOnly,
            phoneCountry,
            source,
            hasPortfolio: !!area.querySelector('input[name="urls[Portfolio]"]'),
            unverified: invalid || rejected.has(element),
        });
    }
    return tools.inspectStep(runtime, context.kind, totals, controls, files, selected, optionalPreference);
}
