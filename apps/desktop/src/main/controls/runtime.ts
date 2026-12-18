/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Runtime
 */

import type { Field, HistoryKind } from "@get-hired/career-application";
import type { classifyPage } from "../context.ts";
import type { Operation } from "../page.ts";

export type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement;
export type Edit = { field: Field; value: string; url: string; fingerprint: string };
export type ControlRuntime = ReturnType<typeof createRuntime>;

// This function and its consumers are serialized independently. The isolated
// world owns DOM identities and trusted edits across scans of one posting.
export function createRuntime(operation: Operation, context: ReturnType<typeof classifyPage>, posting?: string) {
    const { area, platform } = context;
    const applying = context.kind === "application" || context.kind === "step";
    const visible = (node: Element) => !node.closest("[inert],[hidden],[aria-hidden=true]") &&
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && node.getClientRects().length > 0;
    const headings = () => Array.from(document.querySelectorAll<HTMLElement>(
        '[aria-current=step],[data-automation-id="progressBarActiveStep"],h1,h2,h3,[role=heading]'))
        .filter(visible).map(node => node.innerText.trim());
    const titles = headings();
    const errorTitle = (title: string) => /^error$/i.test(title);
    const siteError = titles.some(errorTitle);
    const heading = titles.join(" ").slice(0, 500);
    // An upload error can add a heading without advancing the application.
    // Keep full headings in write identities but do not restart autofill.
    const step = JSON.stringify([location.href, titles.filter(title => !errorTitle(title)).join(" ").slice(0, 500)]);
    const identityStep = JSON.stringify([location.href, heading]);
    const world = globalThis as typeof globalThis & {
        rejected?: WeakSet<Element>;
        fieldIds?: WeakMap<Element, { id: string; fingerprint: string }>;
        fieldPosting?: string;
        answerChanges?: Map<string, unknown>;
        watchedAnswers?: WeakMap<Element, AbortController>;
        listening?: boolean;
        changed?: Map<Element, Edit>;
        watch?: WeakMap<Element, { fingerprint: string; id: string; read: () => Edit | undefined }>;
    };
    if (world.fieldPosting !== posting) {
        world.fieldPosting = posting;
        world.rejected = new WeakSet();
        world.fieldIds = world.watch = undefined;
        world.changed?.clear();
    }
    if (operation.action === "scan" && operation.learn && applying && !world.listening) {
        world.changed = new Map();
        world.listening = true;
        function record(event: Event) {
            const target = event.target;
            if (!event.isTrusted || !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement ||
                target instanceof HTMLTextAreaElement)) return;
            // A scripted radio click also generates a trusted change. Only the
            // click itself distinguishes it from a user's choice.
            if ((target.type === "radio") !== (event.type === "click")) return;
            const changed = world.changed;
            if (!changed) return;
            changed.delete(target);
            const edit = world.watch?.get(target)?.read();
            if (edit && changed.size < 100) changed.set(target, edit);
        }
        document.addEventListener("change", record, true);
        document.addEventListener("click", record, true);
    }
    const learning = operation.action === "scan" && operation.learn && applying;
    const prior = world.watch;
    const learned: { field: Field; value: string }[] = [];
    if (operation.action === "scan" && operation.learn !== undefined) {
        world.watch = learning ? new WeakMap() : undefined;
        // A site can remove the whole step synchronously in its change handler.
        // Keep only edits verified before removal in the same document and posting.
        if (learning) for (const [node, edit] of world.changed ?? []) {
            if (!node.isConnected && edit.url === location.href) learned.push({ field: edit.field, value: edit.value });
        }
        if (!learning) world.changed?.clear();
    }
    const ids = world.fieldIds ??= new WeakMap();
    function identify(element: Element, fingerprint: string) {
        fingerprint = identityStep + fingerprint;
        let identity = ids.get(element);
        if (identity?.fingerprint !== fingerprint) {
            identity = { id: crypto.randomUUID(), fingerprint };
            ids.set(element, identity);
        }
        return identity.id;
    }
    function classify(value: string): HistoryKind | undefined {
        const text = value.toLowerCase().replace(/[-_]/g, " ");
        if (/education|academic history|school history|教育经历/.test(text)) return "education";
        if (/projects?|项目经历/.test(text)) return "project";
        if (/work ?(experience|history)|employment|professional experience|工作经历/.test(text)) return "work";
    }
    function sectionOf(element: Element) {
        let parent = element.parentElement;
        while (parent && parent !== document.body) {
            const title = Array.from(parent.children).filter(e => e.matches("legend,h2,h3,h4,[role=heading]") &&
                !!(e.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1)?.textContent;
            const kind = classify([parent.getAttribute("data-automation-id"), parent.getAttribute("aria-label"),
            parent.id, parent.className, title].join(" "));
            if (kind) return kind;
            if (parent.matches("form,main")) break;
            parent = parent.parentElement;
        }
    }
    const rejected = world.rejected ??= new WeakSet();
    let completed = 0, requiredComplete = 0;
    function count(required: boolean) {
        completed++;
        if (required) requiredComplete++;
    }
    const referrer = document.referrer ? new URL(document.referrer).hostname : "";
    const source = /(^|\.)linkedin\.com$/.test(referrer) ? "LinkedIn" : /(^|\.)indeed\.com$/.test(referrer) ? "Indeed" :
        /(^|\.)github\.com$/.test(referrer) ? "GitHub" : undefined;
    const wrapperSelector = '[data-automation-id^="formField"],.application-question,.ashby-application-form-field-entry,.field,fieldset';
    const titleSelector = '.application-label,.ashby-application-form-question-title,legend,[data-automation-id="formLabel"]';
    const clean = (label: string) => label.replace(/\s+/g, " ").replace(/\s*(?:No location found.*|Loading\.{3})$/i, "")
        .replace(/\s+(?:Select One|Select an option)( Required)?$/i, "").replace(/\s*[*＊✱]+\s*$/, "").trim();
    function metadata(node: Element, label: string) {
        const wrap = node.closest(wrapperSelector);
        const title = wrap?.querySelector<HTMLElement>(titleSelector);
        const required = node.matches(":required,[aria-required=true]") ||
            /[✱＊*]| Required$/i.test(label + " " + (title?.innerText ?? "") + " " + (node.getAttribute("aria-label") ?? "").trim()) ||
            !!title?.matches('[class*="_required_"],.required') || !!wrap?.querySelector('.required-indicator,[aria-label=Required]');
        const description = (node.getAttribute("aria-describedby") ?? "").split(/\s+/)
            .map(id => document.getElementById(id)?.innerText).join(" ").trim() ||
            wrap?.querySelector<HTMLElement>(".field-description,.application-description,.ashby-application-form-question-description")?.innerText;
        const legend = node.closest("fieldset")?.querySelector<HTMLElement>("legend")?.innerText;
        return {
            required, help: description?.replace(/\s+/g, " ").slice(0, 400) || undefined,
            group: legend && clean(legend) !== clean(label) ? clean(legend).slice(0, 100) : undefined
        };
    }
    const fields: Field[] = [];
    function labelOf(node: Control) {
        const labelled = (node.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.innerText).join(" ").trim();
        const copy = node.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        copy?.querySelectorAll("select,textarea,input,script,style,button").forEach(n => n.remove());
        const wrapper = node.closest(wrapperSelector);
        const title = wrapper?.querySelector<HTMLElement>(".application-label,.ashby-application-form-question-title")?.innerText;
        return (title || labelled || node.getAttribute("aria-label") || copy?.textContent?.trim() ||
            wrapper?.querySelector<HTMLElement>('label,[data-automation-id="formLabel"]')?.innerText ||
            node.getAttribute("placeholder") || node.name).replace(/\s+/g, " ").trim();
    }
    function notify(element: Element) {
        ids.delete(element);
        element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function available(node: Element) {
        return visible(node) && !node.matches(":disabled,[readonly],[aria-disabled=true]") &&
            !node.closest('a,[role=link],[formaction],button:not([type=button]),input[type=submit],input[type=image],input[type=reset]');
    }
    function inputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
        const proto = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    }
    const wait = (time: number) => new Promise(resolve => setTimeout(resolve, time));
    async function verify(element: Element, accepted: () => boolean, delay = 75) {
        if (delay) await wait(delay);
        const ok = element.isConnected && area.contains(element) && accepted() && !element.matches(':invalid,[aria-invalid=true]');
        if (!ok) {
            rejected.add(element);
            element.addEventListener("input", () => rejected.delete(element), { once: true });
        } else rejected.delete(element);
        return ok;
    }
    return {
        area, platform, applying, operation, posting, world, ids, rejected, identify, visible, available, verify, wait,
        fields, count, totals: () => ({ completed, requiredComplete }), labelOf, metadata, wrapperSelector, titleSelector, clean,
        headings, errorTitle, siteError, heading, step, identityStep, classify, sectionOf, source, learning, prior, learned,
        inputValue, notify
    };
}
