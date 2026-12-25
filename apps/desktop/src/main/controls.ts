/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Controls
 */

import { affirmativeFollowUp, optionPlan, type Field, type privacy } from "@get-hired/career-application";
import type { classifyPage } from "./context.ts";
import type { Operation } from "./controls/operation.ts";

import { createRuntime, type Control } from "./controls/runtime.ts";
import { beginScan } from "./controls/scan.ts";
import { createLabels } from "./controls/labels.ts";
import { createUpload } from "./controls/upload.ts";
import { createMenuWriter } from "./controls/menu-write.ts";
import { advanceInteraction } from "./controls/interaction.ts";
import { controlAdapters } from "./controls/adapters.ts";
import { findCandidate } from "./controls/candidates.ts";
import { selectionReceipt } from "./controls/receipt.ts";
import { createMenus } from "./controls/menus.ts";
import { inspectGroups } from "./controls/groups.ts";
import { inspectStep } from "./controls/step.ts";
import { createFiles } from "./controls/files.ts";
import { createInspector } from "./controls/describe.ts";
import { watchEdit } from "./controls/learning.ts";
import { fillControl, fillWorkDate } from "./controls/fill.ts";

// Serialize the same named functions in both top-level and embedded forms.
const helpers = {
    affirmativeFollowUp,
    controlAdapters,
    advanceInteraction,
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
    fillWorkDate,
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
    if (operation.action === "resumeInteraction") {
        return tools.advanceInteraction(runtime);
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
    // Greenhouse leaves Attach in the DOM when the applicant chooses
    // Enter manually. Only the visible editor in the same group owns the slot.
    const manualDocuments = new Map<Element, string>();
    if (platform === "Greenhouse" && runtime.applying) {
        for (const name of ["cover_letter", "resume"]) {
            const group = area.querySelector('.file-upload[role=group][aria-labelledby="upload-label-' + name + '"]');
            const editor = group?.querySelector<HTMLTextAreaElement>("textarea#" + name + "_text");
            const file = group?.querySelector<HTMLInputElement>("input[type=file]#" + name);
            const title = group?.querySelector<HTMLElement>("#upload-label-" + name)?.innerText;
            if (editor && visible(editor) && title) {
                if (file) {
                    handled.add(file);
                }
                manualDocuments.set(editor, title);
            }
        }
    }
    const prerequisites = new Map<Control, NonNullable<Field["prerequisite"]>>();
    function bindChoice(parent: Element, question: string, affirmative: boolean) {
        if (!protect || protect({ label: question })) {
            return;
        }
        const next = controls.find(
            (node) =>
                !parent.contains(node) && !!(parent.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING),
        );
        if (next && "form" in next && next.form === parent.closest("form")) {
            prerequisites.set(next, { question, affirmative });
        }
    }
    const grouped = await tools.inspectGroups(runtime, handled, bindChoice, protect);
    if (grouped !== undefined) {
        return grouped;
    }
    for (const element of controls) {
        if (handled.has(element) || optionalPreference(element)) {
            continue;
        }
        // Overlapping scans must not replace a live ID or count a partial edit
        // as complete while the site is still resolving the selection.
        if (runtime.world.interaction?.element === element) {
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
        const manual = manualDocuments.get(element);
        const raw = manual ?? labelOf(element);
        const meta = metadata(element, raw);
        if (manual) {
            meta.required ||= !!element.closest(".file-upload[aria-required=true]");
        }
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
        if (manual && element.id === "resume_text") {
            control.siteOnly = true;
        }
        // Inspect the current selection even when the parent is already filled.
        const prerequisite = tools.affirmativeFollowUp(control.label) ? prerequisites.get(element) : undefined;
        if (
            !control.section &&
            !control.invalid &&
            !control.siteOnly &&
            !meta.group &&
            !meta.help &&
            control.options.length === 2 &&
            ["yes", "no"].every((v) => control.options.some((o) => o.text.toLowerCase() === v)) &&
            protect &&
            !protect({ label: control.label, hint: control.hint })
        ) {
            if (control.radios.length === 2) {
                bindChoice(
                    control.radios[1]!,
                    control.label,
                    control.radios.some((r) => r.checked && control.radioText(r).toLowerCase() === "yes"),
                );
            } else if (element instanceof HTMLSelectElement && !element.multiple) {
                bindChoice(element, control.label, element.selectedOptions[0]?.label.trim().toLowerCase() === "yes");
            }
        }
        if (prerequisite) {
            control.fingerprint += JSON.stringify(prerequisite.question);
        }
        tools.watchEdit(runtime, control, protect, prerequisite);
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

        const phoneCountry = platform === "Greenhouse" && element.id === "country" && !!area.querySelector("#phone");
        if (operation.action === "focusMenu" && id === operation.id && !siteOnly && custom) {
            if (operation.preview && (occupied || invalid || rejected.has(element))) {
                return [];
            }
            const result = await menus.focus(element, operation.preview);
            if (result !== undefined) {
                return result;
            }
        }
        if (operation.action === "fill" && id === operation.id) {
            if (
                operation.prerequisite &&
                (!prerequisite?.affirmative || operation.prerequisite !== prerequisite.question)
            ) {
                return false;
            }
            if (control.datePart && element instanceof HTMLInputElement && !siteOnly) {
                return tools.advanceInteraction(runtime, {
                    element,
                    iterator: tools.fillWorkDate(runtime, element, operation.value),
                });
            }
            if (custom && !siteOnly) {
                const choose = tools.createMenuWriter(
                    runtime,
                    menus,
                    normalize,
                    tools.optionPlan,
                    tools.findCandidate,
                    tools.selectionReceipt,
                );
                return tools.advanceInteraction(runtime, {
                    element,
                    iterator: choose(element, operation.value, phoneCountry ? "Country phone code" : label),
                });
            }
            return tools.fillControl(runtime, control, operation);
        }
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
            prerequisite,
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
