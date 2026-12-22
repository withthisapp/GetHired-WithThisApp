/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Step
 */

import type { AddRow } from "@get-hired/career-application";
import type { Control, ControlRuntime } from "./runtime.ts";
import type { createMenus } from "./menus.ts";
import type { createFiles } from "./files.ts";

// Runs in the page after all controls are inspected. A step may advance
// only if the live form still satisfies every navigation check.
export function inspectStep(
    runtime: ControlRuntime,
    kind: string,
    totals: Record<AddRow["section"], number>,
    controls: Control[],
    files: ReturnType<typeof createFiles>,
    selected: ReturnType<typeof createMenus>["selected"],
    optionalPreference: (node: Element) => boolean,
) {
    const {
        area,
        platform,
        applying,
        operation,
        world,
        ids,
        identify,
        visible,
        available,
        fields,
        labelOf,
        siteError,
        heading,
        step,
        classify,
        sectionOf,
        learning,
        learned,
    } = runtime;
    const result = files.finish();
    if (result instanceof Promise) {
        return result;
    }
    const { resume, pendingUpload, resumeRequired, resumeStatus } = result;
    const add: AddRow[] = [];
    // Workday renders Add and Add Another without a type or a form owner.
    // Never accept an implicit submitter inside a form.
    const addButtons = runtime.workdayStep
        ? 'button[type="button"],button[data-automation-id=add-button]:not([type])'
        : 'button[type="button"]';
    for (const button of area.querySelectorAll<HTMLButtonElement>(addButtons)) {
        const standalone =
            !button.hasAttribute("type") &&
            !button.form &&
            !button.closest("form,a,[role=link],[formaction],[form]") &&
            visible(button) &&
            !button.matches(":disabled,[aria-disabled=true]");
        if ((!standalone && !available(button)) || button.form?.querySelector('input[type="password"]')) {
            continue;
        }
        const label = (button.innerText || button.getAttribute("aria-label") || "")
            .trim()
            .replace(/^\+\s*/, "")
            .replace(/\s+/g, " ");
        if (
            !/^add(?: another| more| new)?(?: work experience| employment| education| project| experience| school)?$/i.test(
                label,
            )
        ) {
            continue;
        }
        const section = classify(label) ?? sectionOf(button);
        if (!section || !applying) {
            continue;
        }
        const id = identify(button, JSON.stringify([location.href, label, section]));
        if (operation.action === "add" && id === operation.id && section === operation.section) {
            button.click();
            return true;
        }
        add.push({ id, section, count: totals[section] });
    }
    let next: string | undefined;
    const workday = runtime.workdayStep;
    const number = (workday?.innerText ?? heading).match(/\bstep\s+(\d+)\s+(?:of|\/)\s*(\d+)\b/i);
    const allButtons = Array.from(
        document.querySelectorAll<HTMLButtonElement>("button,input[type=submit],[role=button]"),
    ).filter(visible);
    const unsafe =
        /submit|finish|review|confirm|declar|consent|signature|attest|certify|agree|voluntary|disclosure|self.identif|提交|确认/i;
    // Workday places its untyped Next button outside the form. Never
    // accept a native submitter, even if its visible label says Next.
    const footer = (button: HTMLButtonElement) =>
        workday &&
        !button.form &&
        button.matches("button[data-automation-id=pageFooterNextButton]:not([type])") &&
        !button.matches(":disabled,[aria-disabled=true]") &&
        !button.closest("a,[role=link],[formaction]") &&
        !!button.closest("main")?.contains(workday) &&
        /^next$/i.test(button.innerText.trim());
    const candidates = allButtons.filter(
        (button) =>
            (footer(button) ||
                (area.contains(button) && button.matches('button[type="button"]') && available(button))) &&
            !button.hasAttribute("form") &&
            /^(next( step)?|save and continue|continue|下一步)$/i.test(button.innerText.trim()),
    );
    const unchecked = Array.from(
        area.querySelectorAll("input[type=checkbox]:not(:checked),[role=checkbox]:not([aria-checked=true])"),
    ).some((c) => !workday || (!optionalPreference(c) && !runtime.endedJob(c)));
    // Only known optional inputs may stay blank. Verify both the scanned
    // field and its live input. Unknown controls and failed edits still block.
    const skippable = new Set<Element>();
    for (const field of fields) {
        if (field.appendable && !field.unverified) {
            const control = controls.find((c) => ids.get(c)?.id === field.id);
            if (control) {
                skippable.add(control);
            }
        }
        if (!field.required && !field.siteOnly && !field.unverified && !field.section && !field.custom) {
            const input = controls.find((c) => ids.get(c)?.id === field.id);
            const link =
                /^(?:(?:personal )?website|portfolio|linkedin|github|other website)(?: (?:url|profile|link))?(?: \(optional\))?$/i.test(
                    field.label,
                );
            const secondary =
                workday &&
                input?.matches("input[aria-required=false]:is(#address--addressLine2,#phoneNumber--extension)");
            if (
                (link || secondary) &&
                input instanceof HTMLInputElement &&
                ["url", "text"].includes(input.type) &&
                !input.value &&
                !input.required &&
                !/\brequired\b/i.test(field.help ?? "")
            ) {
                skippable.add(input);
            }
        }
    }
    if (
        applying &&
        area !== workday &&
        !unchecked &&
        number &&
        Number(number[1]) > 0 &&
        Number(number[1]) < Number(number[2]) &&
        Number(number[2]) <= 20 &&
        fields.length === skippable.size &&
        !resume &&
        !siteError &&
        !pendingUpload &&
        candidates.length === 1 &&
        !unsafe.test(heading) &&
        !Array.from(area.querySelectorAll("[role=radiogroup]")).some(
            (group) =>
                visible(group) && !group.matches("[aria-checked=true]") && !group.querySelector("[aria-checked=true]"),
        ) &&
        !controls.some(
            (c) =>
                c instanceof HTMLInputElement &&
                c.type === "radio" &&
                visible(c) &&
                !controls.some(
                    (other) =>
                        other instanceof HTMLInputElement &&
                        other.type === "radio" &&
                        other.name === c.name &&
                        other.form === c.form &&
                        other.checked,
                ),
        ) &&
        !allButtons.some((b) =>
            unsafe.test(
                [
                    b.innerText,
                    b.value,
                    b.getAttribute("aria-label"),
                    b.title,
                    b.id,
                    b.name,
                    b.getAttribute("onclick"),
                ].join(" "),
            ),
        ) &&
        !area.querySelector(":invalid,[aria-invalid=true],[aria-busy=true]") &&
        Array.from(area.querySelectorAll("[role=alert]")).every((node) => resumeStatus && files.success(node)) &&
        !controls.some(
            (c) =>
                visible(c) &&
                (unsafe.test(labelOf(c)) ||
                    (c.matches(
                        "input:not([type=radio],[type=checkbox],[type=hidden],[type=button],[type=submit]),select,textarea",
                    ) &&
                        "value" in c &&
                        !c.value &&
                        !skippable.has(c) &&
                        !runtime.workDate(c)?.value &&
                        !(
                            c instanceof HTMLInputElement &&
                            (c.matches("[role=combobox]") ||
                                (workday &&
                                    (c.id === "phoneNumber--countryPhoneCode" ||
                                        /^education-\d+--fieldOfStudy$/.test(c.id)))) &&
                            selected(c)
                        ))),
        )
    ) {
        const button = candidates[0];
        if (!button) {
            return false;
        }
        next = identify(button, JSON.stringify(["next", button.innerText, number[0]]));
        if (operation.action === "next" && operation.id === next) {
            ids.delete(button);
            // Even a type=button can synchronously request a native submit.
            function preventSubmit(event: Event) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
            window.addEventListener("submit", preventSubmit, true);
            try {
                button.click();
            } finally {
                window.removeEventListener("submit", preventSubmit, true);
            }
            return true;
        }
    }
    if (operation.action === "reveal") {
        const field = fields.find((item) => item.id === operation.id);
        const target = runtime.revealTarget();
        if ((!field && operation.id !== resume) || !target?.isConnected) {
            return "unavailable";
        }
        const label = target instanceof HTMLInputElement && Array.from(target.labels ?? []).find(visible);
        const anchor =
            label ||
            target.closest(runtime.wrapperSelector + ",.file-upload,.resume-upload,[data-qa=resume-upload]") ||
            target;
        if (!visible(anchor)) {
            return "unavailable";
        }
        anchor.scrollIntoView({ block: "center" });
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            anchor.animate([{ outline: "3px solid #188464" }, { outline: "3px solid transparent" }], 1800);
        }
        if (!field?.unverified || !(target instanceof HTMLElement) || target.matches('input[type="file"]')) {
            return "revealed";
        }
        // A grouped question is identified by its wrapper, not a particular answer.
        const control = target.matches(
            "fieldset,[role=group],[role=radiogroup],.ashby-application-form-input-yesno,.ashby-application-form-field-entry",
        )
            ? Array.from(
                  target.querySelectorAll<HTMLElement>("input[type=radio],button[type=button],[role=radio][tabindex]"),
              ).find(available)
            : target;
        if (!control || !available(control) || control.matches('input[type="file"]')) {
            return "revealed";
        }
        control.focus({ preventScroll: true });
        if (!document.contains(target)) {
            return "unavailable";
        }
        return document.activeElement === control ? "focused" : "revealed";
    }
    if (operation.action !== "scan") {
        return false;
    }
    if (learning) {
        world.changed?.clear();
    }
    const final = allButtons.some((b) => /^(submit( (my )?application)?|finish|提交申请)$/i.test(b.innerText.trim()));
    const issue =
        area.matches("[aria-busy=true],[aria-invalid=true]") ||
        pendingUpload ||
        siteError ||
        fields.length >= 100 ||
        Array.from(area.querySelectorAll("[aria-invalid=true],[aria-busy=true]")).some(
            (e) => !e.matches("form,fieldset") && visible(e),
        );
    // Empty required inputs block advancement but are normal on a blank form.
    const blocked =
        issue || Array.from(area.querySelectorAll(":invalid")).some((e) => !e.matches("form,fieldset") && visible(e));
    const guest = applying && allButtons.some((b) => /^(sign in|log in)$/i.test(b.innerText.trim()));
    const editableDocument =
        runtime.boardDocument &&
        !issue &&
        !guest &&
        !number &&
        !candidates.length &&
        !add.length &&
        !unsafe.test(heading) &&
        !Array.from(area.querySelectorAll("[role=alert]")).some(visible)
            ? runtime.boardDocument
            : undefined;
    fields.sort((a, b) => runtime.compare(a.id, b.id));
    const resumeIndex = resume ? fields.filter((field) => runtime.compare(field.id, resume) < 0).length : undefined;
    const token = identify(
        document.documentElement,
        JSON.stringify([kind, fields.map((f) => f.id), add, resume, next, guest, final, editableDocument]),
    );
    return {
        fields,
        add,
        resume,
        ...runtime.totals(),
        resumeIndex,
        resumeRequired,
        resumeStatus,
        letterStatus: result.letterStatus,
        next,
        nextLabel: next && candidates[0]?.innerText.trim(),
        step,
        token,
        editableDocument,
        guest,
        final,
        blocked,
        progress: number?.[0],
        heading: heading.slice(0, 180),
        platform: applying ? platform : undefined,
        learned,
    };
}
