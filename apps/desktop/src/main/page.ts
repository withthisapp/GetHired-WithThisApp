/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Page
 */

import type { Field } from "@get-hired/agent-assistant";
import type { WebContents } from "electron";

type Operation = { action: "scan" | "job" } | { action: "fill"; id: string; value: string };

// This self-contained function runs in a separate JS world in the active main frame.
// The page never receives a preload, IPC access, model output or the rest of the profile.
function inspect(operation: Operation, expectedURL: string) {
    if (location.href !== expectedURL || location.protocol !== "https:") return null;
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
    const fields: Field[] = [];
    for (const element of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select")) {
        if (fields.length >= 100) break;
        const select = element instanceof HTMLSelectElement;
        const kind = select ? "select" : element.type;
        if (!["text","email","tel","url","textarea","select"].includes(kind) ||
            element.matches(":disabled,[readonly],[aria-disabled=true]") ||
            element.closest("[inert],[hidden],[aria-hidden=true]") || element.form?.querySelector('input[type="password"]') ||
            !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            element.clientWidth < 8 || element.clientHeight < 8 || (select && element.multiple)) continue;
        const auto = element.autocomplete.split(" ").at(-1) ?? "";
        if (/password|one-time-code|^cc-|username|webauthn/.test(auto)) continue;
        if (element.value !== "") { ids.delete(element); continue; }
        const labelled = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.innerText).join(" ").trim();
        const labelNode = element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        labelNode?.querySelectorAll("select,textarea,input,script,style").forEach(n => n.remove());
        const label = (labelled || element.getAttribute("aria-label") || labelNode?.textContent?.trim() ||
            element.getAttribute("placeholder") || element.name).replace(/\s+/g, " ").trim();
        if (!label || label.length > 500) continue;
        const options = select ? Array.from(element.options).filter(o => o.value && !o.matches(":disabled") && !o.hidden)
            .slice(0, 400).map(o => ({ text: o.label.trim().slice(0, 160), value: o.value.slice(0, 160) })) : [];
        const hint = [element.name, element.id, element.getAttribute("placeholder")].join(" ").slice(0, 500);
        const fingerprint = JSON.stringify([location.href, label, kind, auto, options, hint]);
        let identity = ids.get(element);
        if (identity?.fingerprint !== fingerprint) {
            identity = { id: crypto.randomUUID(), fingerprint };
            ids.set(element, identity);
        }
        if (operation.action === "fill" && identity.id === operation.id) {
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
        fields.push({ id: identity.id, label, hint, kind, autocomplete: auto, options });
    }
    return operation.action === "scan" ? fields : false;
}

export function inspectPage(contents: WebContents, operation: Operation) {
    const url = contents.getURL();
    if (!url.startsWith("https://") || contents.isLoadingMainFrame()) throw new Error("No active document");
    const code = "(" + inspect.toString() + ")(" + JSON.stringify(operation) + "," + JSON.stringify(url) + ")";
    return contents.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
}
