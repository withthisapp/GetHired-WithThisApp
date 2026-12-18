/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Page
 */

import { inspectChild } from "./frames.ts";
import { placeKey, privacy } from "@get-hired/career-application";
import { controlHelpers, inspectControls } from "./controls.ts";
import type { HistoryKind } from "@get-hired/career-application";
import { classifyPage } from "./context.ts";
import type { WebContents } from "electron";

export type Operation = { action: "focusMenu"; id: string } | { action: "upload"; id: string; pdf: string; letter?: true } | { action: "next"; id: string } |
{ action: "scan"; learn?: boolean } | { action: "observe"; force: boolean } | { action: "job" | "detect" | "entry" } | { action: "add"; id: string; section: HistoryKind } | { action: "fill"; id: string; value: string; capture?: { record: string; question: string } };

// This self-contained function runs in a separate JS world in the active main frame.
// The page never receives a preload, IPC access, model output or the rest of the profile.
function inspect(operation: Operation, expectedURL: string, classifyDocument: typeof classifyPage,
    readControls: typeof inspectControls, normalize: typeof placeKey, helpers: Parameters<typeof inspectControls>[3], embedded: boolean, outerPosting?: string, protect?: typeof privacy) {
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
        if (!embedded && !operation.force && !changes.dirty && performance.now() - changes.sampled < 3000) return "unchanged";
        changes.dirty = false;
        changes.sampled = performance.now();
    }
    const context = classifyDocument();
    const blocked = ["sign-in", "register", "verify", "submitted"].includes(context.kind);
    let child: string | undefined;
    if (!embedded && context.kind === "ordinary" && operation.action !== "detect" && operation.action !== "job") {
        const frames = Array.from(context.area.querySelectorAll("iframe[src]")).filter(frame => {
            if (!(frame instanceof HTMLIFrameElement) || !frame.src.startsWith("https://") ||
                frame.closest("[hidden],[inert],[aria-hidden=true]") || frame.clientWidth < 200 || frame.clientHeight < 100 ||
                !frame.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
            const target = new URL(frame.src);
            return target.origin === location.origin && /career|job|application|apply/i.test(target.pathname + frame.title) ||
                /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com)$/.test(target.hostname);
        });
        if (frames.length === 1) child = (frames[0] as HTMLIFrameElement).src;
    }
    function readPosting() {
        // Automatic extraction never falls back to body text or the user's selection.
        const readable = (e: HTMLElement) => !e.closest("form,[contenteditable],[hidden],[aria-hidden=true]") &&
            !e.querySelector("form,textarea,select,[contenteditable],input") &&
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).find(readable);
        const root = Array.from(document.querySelectorAll<HTMLElement>('[itemprop="description"], #job-details, .jobs-description__content, #jobDescriptionText, ' +
            '[data-automation-id="jobPostingDescription"], .job__description, .job-description, [data-testid="job-description"], ' +
            '.posting-page .section-wrapper, .job-ad-description, .ashby-job-posting-brief-description, ' +
            '.ashby-job-posting-description, #overview .descriptionText, [data-qa="job-description"], .job__description-content, .job-post-description, #job-description, #jobDescription, [data-job-description]')).find(e => readable(e) && e.innerText.trim().length >= 160) ??
            Array.from(document.querySelectorAll<HTMLElement>("article,section")).find(section =>
                /^(job description|about (the|this) role|职位描述|岗位描述)$/i.test(
                    section.querySelector<HTMLElement>(":scope > h2, :scope > h3")?.innerText.trim() ?? "") && readable(section));
        const heading = visible('[itemprop="title"], .job-details-jobs-unified-top-card__job-title, ' +
            '[data-automation-id="jobPostingHeader"], .ashby-job-posting-heading, .posting-headline h2') ?? visible("h1");
        if (!root || !heading) return null;
        const title = heading.innerText.trim().replace(/\s+/g, " ").slice(0, 180);
        const host = location.hostname;
        const brand = host.endsWith(".lever.co") && document.title.endsWith(" - " + title) ?
            document.title.slice(0, -title.length - 3) :
            host.endsWith(".ashbyhq.com") && document.title.startsWith(title + " @ ") ? document.title.slice(title.length + 3) :
                host.endsWith(".greenhouse.io") ? document.title.split(title + " at ")[1] :
                    host.endsWith(".myworkdayjobs.com") ? host.split(".")[0] : undefined;
        const employer = visible('[itemprop="hiringOrganization"], .job-details-jobs-unified-top-card__company-name, ' +
            '[data-company-name], [data-testid="inlineHeader-companyName"], .company-name')?.innerText.trim().slice(0, 300) || brand?.trim().slice(0, 300) || "";
        const description = root.innerText.trim().replace(/[ \t]+/g, " ").slice(0, 15000);
        if (!title || description.length < 160) return null;
        const city = visible('[itemprop="jobLocation"],[data-automation-id="locations"],.posting-categories .location,.job__location,.location')?.innerText.trim().slice(0, 240);
        return { title, employer, location: city, description: [title, employer, description].filter(Boolean).join("\n") };
    }
    // Only follow a visible same-job GET link. Never delegate a URL, button
    // click or form submission to the model.
    function entry() {
        if (embedded || child || context.kind !== "ordinary") return;
        const base = location.pathname.replace(/\/$/, "");
        const matches = Array.from(document.links).filter((a): a is HTMLAnchorElement => {
            if (!(a instanceof HTMLAnchorElement) || !a.getClientRects().length ||
                a.closest("form,[hidden],[inert],[aria-hidden=true],[aria-disabled=true]") ||
                !a.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
                a.origin !== location.origin || a.username || a.password || a.download || a.search || a.hash) return false;
            const label = a.innerText.trim();
            if (!label || label.length > 120 || /submit|sign in|log in|register|finish|提交|登录/i.test(label)) return false;
            if (context.platform === "Lever") return a.pathname === base + "/apply";
            if (context.platform === "Ashby") return a.pathname === base + "/application";
            if (context.platform !== "Workday" || !base.includes("/job/")) return false;
            return a.pathname === base + "/apply" && a.dataset.automationId === "adventureButton" ||
                a.pathname === base.replace(/\/apply$/, "") + "/apply/applyManually";
        });
        const link = matches.find(a => a.pathname.endsWith("/applyManually")) ?? matches[0];
        if (link) return { url: link.href, label: link.innerText.trim(), platform: context.platform, manual: link.pathname.endsWith("/applyManually") };
    }
    if (operation.action === "entry") {
        const link = entry();
        return link && { ...link, referrer: document.referrer && new URL(document.referrer).hostname, posting: readPosting(), document: context.key };
    }
    if (operation.action === "observe") {
        const signedIn = Array.from(document.querySelectorAll<HTMLElement>("a,button,[role=menuitem]")).some(e =>
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            /^(sign out|log ?out|退出登录)$/i.test((e.textContent || e.getAttribute("aria-label") || "").trim()));
        const memory = globalThis as typeof globalThis & { answerChanges?: Map<string, unknown> };
        const changes = Array.from(memory.answerChanges?.values() ?? []);
        memory.answerChanges?.clear();
        return {
            child, changes, kind: context.kind, document: context.key, method: "method" in context ? context.method : undefined,
            signedIn, entry: !!entry(), posting: blocked ? null : readPosting()
        };
    }
    if (blocked) return null;
    if (child) return { child, posting: readPosting() };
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
    if (embedded && context.kind !== "application" && context.kind !== "step") return null;
    return readControls(operation, context, normalize, helpers, outerPosting ?? readPosting()?.description, protect);
}

export function inspectPage(contents: WebContents, operation: Operation) {
    const url = contents.getURL();
    if (!url.startsWith("https://") || contents.isLoadingMainFrame()) throw new Error("No active document");
    const code = (target: string, embedded = false, posting?: string) =>
        "(" + inspect.toString() + ")(" + JSON.stringify(operation) + "," + JSON.stringify(target) + "," +
        classifyPage.toString() + "," + (["observe", "detect", "job"].includes(operation.action) ? "null" : inspectControls.toString()) +
        "," + (["observe", "detect", "job"].includes(operation.action) ? "null,null" : placeKey.toString() + "," + controlHelpers) + "," + embedded + "," + JSON.stringify(posting) +
        (operation.action === "scan" && operation.learn ? "," + privacy.toString() : "") + ")";
    return contents.executeJavaScriptInIsolatedWorld(1001, [{ code: code(url) }]).then(raw => {
        if (!raw?.child) return raw;
        const { child, ...top } = raw;
        return inspectChild(contents, url, child, code(child, true, top.posting?.description)).catch(() => null).then(result => {
            if (operation.action === "observe") {
                if (!result || result === "unchanged" || result.kind === "ordinary") return top;
                return {
                    ...top, kind: result.kind, frame: new URL(child).host, changes: result.changes, document: top.document + "/" + result.document,
                    posting: ["application", "step"].includes(result.kind) ? top.posting ?? result.posting : null
                };
            }
            if (operation.action === "scan" && result) return { ...result, frame: new URL(child).host };
            return result;
        });
    });
}
