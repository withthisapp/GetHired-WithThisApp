/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Page
 */

import type { AddRow, Field, HistoryKind } from "@get-hired/career-application";
import { classifyPage } from "./context.ts";
import type { WebContents } from "electron";

type Operation = { action: "observe"; force: boolean } | { action: "scan" | "job" | "detect" } | { action: "add"; id: string; section: HistoryKind } | { action: "fill"; id: string; value: string };

// This self-contained function runs in a separate JS world in the active main frame.
// The page never receives a preload, IPC access, model output or the rest of the profile.
function inspect(operation: Operation, expectedURL: string, classifyDocument: typeof classifyPage) {
    if (location.href !== expectedURL || location.protocol !== "https:") return null;
    if (operation.action === "observe") {
        const state = globalThis as typeof globalThis & { pageChanges?: { dirty: boolean; sampled: number } };
        if (!state.pageChanges) {
            const changes = state.pageChanges = { dirty: true, sampled: 0 } as { dirty: boolean; sampled: number };
            const invalidate = () => { changes.dirty = true; };
            new MutationObserver(invalidate).observe(document, {
                childList: true, subtree: true, characterData: true, attributes: true,
                attributeFilter: ["class", "hidden", "style", "disabled", "aria-hidden", "aria-label", "open", "type", "role"],
            });
            document.addEventListener("input", invalidate, true);
            document.addEventListener("change", invalidate, true);
        }
        const changes = state.pageChanges;
        if (!operation.force && !changes.dirty && performance.now() - changes.sampled < 3000) return "unchanged";
        changes.dirty = false;
        changes.sampled = performance.now();
    }
    const context = classifyDocument();
    const blocked = ["sign-in", "register", "verify", "submitted"].includes(context.kind);
    function readPosting() {
        // Automatic extraction never falls back to body text or the user's selection.
        const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector))
            .find(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
        const root = visible('[itemprop="description"], #job-details, .jobs-description__content, #jobDescriptionText, ' +
            '[data-automation-id="jobPostingDescription"], .job__description, .job-description, [data-testid="job-description"], ' +
            '.posting-page .section-wrapper, .job-ad-description, .ashby-job-posting-brief-description');
        const heading = visible('[itemprop="title"], .job-details-jobs-unified-top-card__job-title, ' +
            '[data-automation-id="jobPostingHeader"], .posting-headline h2') ?? visible("h1");
        if (!root || !heading || root.closest("form,[contenteditable]") || root.querySelector("form,textarea,select,[contenteditable],input")) return null;
        const title = heading.innerText.trim().replace(/\s+/g, " ").slice(0, 180);
        const employer = visible('[itemprop="hiringOrganization"], .job-details-jobs-unified-top-card__company-name, ' +
            '[data-company-name], [data-testid="inlineHeader-companyName"], .company-name')?.innerText.trim().slice(0, 300) ?? "";
        const description = root.innerText.trim().replace(/[ \t]+/g, " ").slice(0, 15000);
        if (!title || description.length < 160 || !/responsibilit|qualifications?|requirements?|experience|you.ll|skills|职责|要求|经验/i.test(description)) return null;
        return { title, employer, description: [title, employer, description].filter(Boolean).join("\n") };
    }
    if (operation.action === "observe") {
        const signedIn = Array.from(document.querySelectorAll<HTMLElement>("a,button,[role=menuitem]")).some(e =>
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            /^(sign out|log ?out|退出登录)$/i.test((e.textContent || e.getAttribute("aria-label") || "").trim()));
        return { kind: context.kind, document: context.key, method: "method" in context ? context.method : undefined,
            signedIn, posting: blocked ? null : readPosting() };
    }
    if (blocked) return null;
    if (operation.action === "detect") return readPosting();
    if (operation.action === "job") {
        const selection = getSelection()?.toString().trim();
        if (selection) return selection.slice(0, 16000);
        const root = document.querySelector("article, [itemprop=description], main, [role=main]") ?? document.body;
        const clone = root.cloneNode(true) as HTMLElement;
        clone.querySelectorAll("form,input,textarea,select,button,nav,header nav,footer,aside,script,style,noscript,svg,[hidden],[aria-hidden=true],[contenteditable]").forEach(n => n.remove());
        clone.querySelectorAll("p,div,li,br,h1,h2,h3").forEach(n => n.append("\n"));
        return (clone.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, 16000);
    }
    const world = globalThis as typeof globalThis & { fieldIds?: WeakMap<Element, { id: string; fingerprint: string }> };
    const ids = world.fieldIds ??= new WeakMap();
    function identify(element: Element, fingerprint: string) {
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
    const groups = { work: new Set<Element>(), project: new Set<Element>(), education: new Set<Element>() };
    const counts = new Map<string, number>();
    const totals = { work: 0, education: 0, project: 0 };
    const fields: Field[] = [];
    for (const element of context.area.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select")) {
        if (fields.length >= 100) break;
        if (element.matches('[data-automation-id="beecatcher"]')) continue;
        const select = element instanceof HTMLSelectElement;
        const kind = select ? "select" : element.type;
        if (!["text","email","tel","url","textarea","select","month","number"].includes(kind) ||
            element.matches(":disabled,[readonly],[aria-disabled=true]") ||
            element.closest("[inert],[hidden],[aria-hidden=true]") || element.form?.querySelector('input[type="password"]') ||
            !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            element.clientWidth < 8 || element.clientHeight < 8 || (select && element.multiple)) continue;
        const auto = element.autocomplete.split(" ").at(-1) ?? "";
        if (/password|one-time-code|^cc-|username|webauthn/.test(auto)) continue;
        const labelled = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.innerText).join(" ").trim();
        const labelNode = element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        labelNode?.querySelectorAll("select,textarea,input,script,style").forEach(n => n.remove());
        const label = (labelled || element.getAttribute("aria-label") || labelNode?.textContent?.trim() ||
            element.getAttribute("placeholder") || element.name).replace(/\s+/g, " ").trim();
        if (!label || label.length > 500) continue;
        const options = select ? Array.from(element.options).filter(o => o.value && !o.matches(":disabled") && !o.hidden)
            .slice(0, 400).map(o => ({ text: o.label.trim().slice(0, 160), value: o.value.slice(0, 160) })) : [];
        const hint = [element.name, element.id, element.getAttribute("placeholder")].join(" ").slice(0, 500);
        const section = classify(element.name) ?? sectionOf(element);
        if (!section && (kind === "month" || kind === "number")) continue;
        const limit = !select && element.maxLength >= 0 ? element.maxLength : undefined;
        // Include occupied controls in row numbering, without returning their values.
        let row: number | undefined;
        if (section) {
            const key = section + ":" + label.toLowerCase().replace(/[\d*#]/g, "").trim();
            const group = element.closest('fieldset,[role=group],[data-history-row],[data-automation-id^="workExperience-"],' +
                '[data-automation-id^="education-"],.experience-row,.education-row,.project-row');
            if (group && group.querySelectorAll("input,textarea,select").length > 1) groups[section].add(group);
            const index = group ? [...groups[section]].indexOf(group) : -1;
            row = Math.max(counts.get(key) ?? 0, index);
            counts.set(key, row + 1);
            totals[section] = Math.max(totals[section], row + 1);
        }
        if (element.value !== "") { ids.delete(element); continue; }
        const id = identify(element, JSON.stringify([location.href, label, kind, auto, options, hint, section, row, limit]));
        if (operation.action === "fill" && id === operation.id) {
            if (select) {
                const matches = Array.from(element.options).filter(o => !o.matches(":disabled") && !o.hidden &&
                    o.value && o.label.trim() === operation.value);
                if (matches.length !== 1) return false;
                element.selectedIndex = matches[0].index;
            } else {
                if (element.maxLength >= 0 && operation.value.length > element.maxLength) return false;
                if (kind !== "textarea" && /[\r\n]/.test(operation.value)) return false;
                element.value = operation.value;
                if (!element.validity.valid || element.value !== operation.value) {
                    element.value = "";
                    return false;
                }
            }
            ids.delete(element);
            element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
            element.dispatchEvent(new Event("change", { bubbles: true }));
            return true;
        }
        fields.push({ id, label, hint, kind, autocomplete: auto, options, section, row, limit });
    }
    const add: AddRow[] = [];
    for (const button of context.area.querySelectorAll<HTMLButtonElement>('button[type="button"]')) {
        if (button.matches(":disabled,[aria-disabled=true]") || button.closest("[inert],[hidden],[aria-hidden=true]") ||
            button.form?.querySelector('input[type="password"]') ||
            !button.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const label = (button.innerText || button.getAttribute("aria-label") || "").trim().replace(/^\+\s*/, "").replace(/\s+/g, " ");
        if (!/^add(?: another| more| new)?(?: work experience| employment| education| project| experience| school)?$/i.test(label)) continue;
        const section = classify(label) ?? sectionOf(button);
        if (!section) continue;
        const id = identify(button, JSON.stringify([location.href, label, section]));
        if (operation.action === "add" && id === operation.id && section === operation.section) {
            button.click();
            return true;
        }
        add.push({ id, section, count: totals[section] });
    }
    return operation.action === "scan" ? { fields, add } : false;
}

export function inspectPage(contents: WebContents, operation: Operation) {
    const url = contents.getURL();
    if (!url.startsWith("https://") || contents.isLoadingMainFrame()) throw new Error("No active document");
    const code = "(" + inspect.toString() + ")(" + JSON.stringify(operation) + "," + JSON.stringify(url) + "," + classifyPage.toString() + ")";
    return contents.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
}
