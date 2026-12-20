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
    const headings = () =>
        Array.from(
            document.querySelectorAll<HTMLElement>(
                '[aria-current=step],[data-automation-id="progressBarActiveStep"],h1,h2,h3,[role=heading]',
            ),
        )
            .filter(visible)
            .map((node) => node.innerText.trim());
    const titles = headings();
    const errorTitle = (title: string) =>
        /^error$/i.test(title) || (platform === "Workday" && /^(errors|alerts) found$/i.test(title));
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
        identityStep,
        source,
        inputValue,
        notify,
    };
}
