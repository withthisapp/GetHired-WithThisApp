/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Labels
 */

import type { HistoryKind } from "@get-hired/career-application";

export type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement | HTMLDivElement;

export function createLabels(platform: string | undefined) {
    function classify(value: string): HistoryKind | undefined {
        const text = value.toLowerCase().replace(/[-_]/g, " ");
        if (/education|academic history|school history|教育经历/.test(text)) {
            return "education";
        }
        if (/projects?|项目经历/.test(text)) {
            return "project";
        }
        if (/work ?(experience|history)|employment|professional experience|工作经历/.test(text)) {
            return "work";
        }

        return undefined;
    }

    function sectionOf(element: Element) {
        let parent = element.parentElement;
        while (parent && parent !== document.body) {
            const title = Array.from(parent.children)
                .filter(
                    (e) =>
                        e.matches("legend,h2,h3,h4,[role=heading]") &&
                        !!(e.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
                )
                .at(-1)?.textContent;
            const kind = classify(
                [
                    parent.getAttribute("data-automation-id"),
                    parent.getAttribute("aria-label"),
                    parent.id,
                    parent.className,
                    title,
                ].join(" "),
            );
            if (kind) {
                return kind;
            }
            if (parent.matches("form,main")) {
                break;
            }
            parent = parent.parentElement;
        }

        return undefined;
    }
    const wrapperSelector =
        '[data-automation-id^="formField"],.application-question,.ashby-application-form-field-entry,.field,fieldset';
    const titleSelector =
        '.application-label,.ashby-application-form-question-title,legend,[data-automation-id="formLabel"]';
    const clean = (label: string) =>
        label
            .replace(/\s+/g, " ")
            .replace(/\s*(?:No location found.*|Loading\.{3})$/i, "")
            .replace(/\s+(?:Select One|Select an option)( Required)?$/i, "")
            .replace(/\s*[*＊✱]+\s*$/, "")
            .trim();
    function metadata(node: Element, label: string) {
        const wrap = node.closest(wrapperSelector);
        const title = wrap?.querySelector<HTMLElement>(titleSelector);
        const required =
            node.matches(":required,[aria-required=true]") ||
            /[✱＊*]| Required$/i.test(
                label + " " + (title?.innerText ?? "") + " " + (node.getAttribute("aria-label") ?? "").trim(),
            ) ||
            !!title?.matches('[class*="_required_"],.required') ||
            !!wrap?.querySelector(".required-indicator,[aria-label=Required]");
        const description =
            (node.getAttribute("aria-describedby") ?? "")
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.innerText)
                .join(" ")
                .trim() ||
            wrap?.querySelector<HTMLElement>(
                ".field-description,.application-description,.ashby-application-form-question-description",
            )?.innerText;
        const legend = node.closest("fieldset")?.querySelector<HTMLElement>("legend")?.innerText;
        return {
            required,
            ...(node.matches("input[type=file],textarea") &&
                ((description?.length ?? 0) > 400 || (legend?.length ?? 0) > 100) && { ambiguous: true as const }),
            help: description?.replace(/\s+/g, " ").slice(0, 400) || undefined,
            group: legend && clean(legend) !== clean(label) ? clean(legend).slice(0, 100) : undefined,
        };
    }

    function labelOf(node: Control) {
        const labelled = (node.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.innerText)
            .join(" ")
            .trim();
        const copy = ("labels" in node ? node.labels?.[0]?.cloneNode(true) : undefined) as HTMLElement | undefined;
        copy?.querySelectorAll("select,textarea,input,script,style,button").forEach((n) => void n.remove());
        const wrapper = node.closest(wrapperSelector);
        // Workday's questionnaire buttons can announce only "Select One
        // Required". Prefer the question tied to this field over its state.
        if (platform === "Workday" && node.id.startsWith("primaryQuestionnaire--")) {
            const prompt =
                copy?.textContent.trim() ||
                wrapper?.querySelector<HTMLElement>("[data-automation-id=formLabel],legend,label")?.innerText.trim();
            if (prompt && wrapper?.querySelectorAll('[id^="primaryQuestionnaire--"]').length === 1) {
                return prompt.replace(/\s+/g, " ");
            }
        }
        // Workday appends the selected value to a list button's aria-label.
        // Keep the question stable while verifying the changed value separately.
        if (platform === "Workday" && node.matches("button[type=button][aria-haspopup=listbox]")) {
            const announcement = node
                .getAttribute("aria-label")
                ?.trim()
                .replace(/ Required$/, "");
            const suffix = " " + node.innerText.trim();
            if (announcement?.endsWith(suffix) && announcement.length > suffix.length) {
                return announcement.slice(0, -suffix.length).trim();
            }
        }
        const title = wrapper?.querySelector<HTMLElement>(
            ".application-label,.ashby-application-form-question-title",
        )?.innerText;
        return (
            title ||
            labelled ||
            node.getAttribute("aria-label") ||
            copy?.textContent.trim() ||
            wrapper?.querySelector<HTMLElement>('label,[data-automation-id="formLabel"]')?.innerText ||
            node.getAttribute("placeholder") ||
            (!node.matches("input[type=file]") && node.getAttribute("name")) ||
            ""
        )
            .replace(/\s+/g, " ")
            .trim();
    }

    return { classify, sectionOf, wrapperSelector, titleSelector, clean, labelOf, metadata };
}
