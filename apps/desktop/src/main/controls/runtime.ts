/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Runtime
 */

import type { Field } from "@get-hired/career-application";
import type { classifyPage } from "../context.ts";
import type { Operation } from "./operation.ts";

import type { beginScan } from "./scan.ts";
import type { createLabels } from "./labels.ts";

export type { Control } from "./labels.ts";

export type ControlRuntime = ReturnType<typeof createRuntime>;

export function createRuntime(
    operation: Operation,
    context: ReturnType<typeof classifyPage>,
    tools: { beginScan: typeof beginScan; createLabels: typeof createLabels },
    posting?: string,
) {
    const { area, platform } = context;
    const applying = context.kind === "application" || context.kind === "step";
    const visible = (node: Element) =>
        !node.closest("[inert],[hidden],[aria-hidden=true]") &&
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        node.getClientRects().length > 0;
    // Accessible popovers can temporarily hide the rest of the page from
    // screen readers. Compare the still-rendered headings while resuming
    // the same menu. Control availability always requires full visibility.
    const menuOpen =
        operation.action === "resumeInteraction" &&
        !!document.querySelector("[role=combobox][aria-expanded=true][aria-controls]");
    const headings = () =>
        Array.from(
            document.querySelectorAll<HTMLElement>(
                '[aria-current=step],[data-automation-id="progressBarActiveStep"],h1,h2,h3,[role=heading]',
            ),
        )
            .filter(
                (node) =>
                    visible(node) ||
                    (menuOpen &&
                        !node.closest("[inert],[hidden]") &&
                        node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
                        node.getClientRects().length > 0),
            )
            .map((node) => node.innerText.trim());
    const titles = headings();
    const errorTitle = (title: string) =>
        /^error$/i.test(title) ||
        (platform === "Workday" && /^(?:(?:errors|alerts) found|something went wrong)$/i.test(title));
    const siteError = titles.some(errorTitle);
    const heading = titles.join(" ").slice(0, 500);
    // An upload error can add a heading without advancing the application.
    // Keep full headings in write identities but do not restart autofill.
    const active =
        platform === "Workday"
            ? Array.from(
                  document.querySelectorAll<HTMLElement>(
                      "[data-automation-id=progressBar] [data-automation-id=progressBarActiveStep]",
                  ),
              ).filter(visible)
            : [];
    const workdayStep = active.length === 1 ? active[0] : undefined;
    const step = JSON.stringify([
        location.href,
        workdayStep?.innerText.trim() ||
            titles
                .filter((title) => !errorTitle(title))
                .join(" ")
                .slice(0, 500),
    ]);
    const identityStep = JSON.stringify([location.href, heading]);

    const scan = tools.beginScan(operation, applying, identityStep, posting);
    const { ids, rejected } = scan;
    const labels = tools.createLabels(platform);
    let completed = 0,
        requiredComplete = 0;
    function count(required: boolean) {
        completed++;
        if (required) {
            requiredComplete++;
        }
    }
    const referrer = document.referrer ? new URL(document.referrer).hostname : "";
    let source;
    if (/(^|\.)linkedin\.com$/.test(referrer)) {
        source = "LinkedIn";
    } else if (/(^|\.)indeed\.com$/.test(referrer)) {
        source = "Indeed";
    } else if (/(^|\.)github\.com$/.test(referrer)) {
        source = "GitHub";
    } else {
        source = undefined;
    }
    const fields: Field[] = [];
    function notify(element: Element) {
        ids.delete(element);
        element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function available(node: Element) {
        return (
            visible(node) &&
            !node.matches(":disabled,[readonly],[aria-disabled=true]") &&
            !node.closest(
                "a,[role=link],[formaction],button:not([type=button]),input[type=submit],input[type=image],input[type=reset]",
            )
        );
    }

    // Workday paints each date segment over a five-pixel spinbutton. Only
    // a visible month/year pair tied to a work row can use this path.
    function workDate(node: Element) {
        if (
            !workdayStep ||
            !(node instanceof HTMLInputElement) ||
            !node.matches("input[role=spinbutton]") ||
            !available(node)
        ) {
            return;
        }
        const match = /^workExperience-\d+--(start|end)Date-dateSection(Month|Year)-input$/.exec(node.id);
        const wrapper = node.closest("[data-automation-id=dateInputWrapper]");
        if (
            !match ||
            !wrapper ||
            !visible(wrapper) ||
            wrapper.querySelectorAll("input").length !== 2 ||
            node.dataset.automationId !== "dateSection" + match[2] + "-input" ||
            !wrapper.querySelector("[data-automation-id=dateSectionYear-input]") ||
            !wrapper.querySelector("[data-automation-id=dateSectionMonth-input]")
        ) {
            return;
        }
        const month = match[2] === "Month";
        const placeholder = month ? "MM" : "YYYY";
        const text = node.getAttribute("aria-valuetext")?.trim() ?? "";
        return {
            label: (match[1] === "start" ? "Start" : "End") + (month ? " month" : " year"),
            month,
            value: text && text !== placeholder ? text : node.value,
        };
    }
    function currentJob(node: Element) {
        return (
            workdayStep &&
            node instanceof HTMLInputElement &&
            /^workExperience-\d+--currentlyWorkHere$/.test(node.id) &&
            node.matches(
                "input[type=checkbox][name=currentlyWorkHere][aria-required=false]:not(:required,:disabled,[aria-disabled=true],[readonly])",
            ) &&
            !node.closest("[hidden],[inert],[aria-hidden=true],a,[role=link],button,[formaction]") &&
            Array.from(node.labels ?? []).some(
                (label) => visible(label) && /^I currently work here$/i.test(label.innerText.trim()),
            )
        );
    }
    function endedJob(node: Element) {
        if (!currentJob(node)) {
            return false;
        }
        return ["Month", "Year"].every((part) => {
            const input = document.getElementById(
                node.id.replace(/currentlyWorkHere$/, "endDate-dateSection" + part + "-input"),
            );
            return (
                input &&
                area.contains(input) &&
                /^\d+$/.test(workDate(input)?.value ?? "") &&
                !input.matches("[aria-invalid=true],:invalid")
            );
        });
    }
    function inputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
        const proto = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    }
    const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
    async function verify(element: Element, accepted: () => boolean, delay = 75) {
        if (delay) {
            await wait(delay);
        }
        const ok =
            element.isConnected &&
            area.contains(element) &&
            accepted() &&
            !element.matches(":invalid,[aria-invalid=true]");
        if (!ok) {
            rejected.add(element);
            element.addEventListener("input", () => rejected.delete(element), { once: true });
        } else {
            rejected.delete(element);
        }
        return ok;
    }
    return {
        area,
        platform,
        applying,
        boardDocument: context.boardForm ? context.key : undefined,
        operation,
        posting,

        ...scan,
        ...labels,
        visible,
        available,
        verify,
        wait,
        fields,
        count,
        totals: () => ({ completed, requiredComplete }),
        headings,
        errorTitle,
        siteError,
        heading,
        step,
        workdayStep,
        workDate,
        currentJob,
        endedJob,
        identityStep,
        source,
        inputValue,
        notify,
    };
}
