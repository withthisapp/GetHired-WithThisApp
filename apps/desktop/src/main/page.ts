/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Page
 */

import { trackingOnly } from "@get-hired/career-application/route";
import { inspectChild } from "./frames.ts";
import { placeKey, privacy } from "@get-hired/career-application";
import { controlHelpers, inspectControls } from "./controls.ts";
import type { Operation } from "./controls/operation.ts";
import { classifyPage } from "./context.ts";
import type { WebContents } from "electron";
import { readPosting, readJobText } from "./page/posting.ts";
import { findEntry, jobLinks, overviewEvidence } from "./page/entry.ts";

const pageReaders = { classifyPage, readPosting, readJobText, findEntry, jobLinks, overviewEvidence, trackingOnly };
const serializedReaders =
    "({" +
    Object.entries(pageReaders)
        .map(([name, reader]) => name + ":" + reader.toString())
        .join(",") +
    "})";

// This self-contained function runs in a separate JS world in the active main frame.
// The page never receives a preload, IPC access, model output or the rest of the profile.
function inspect(
    operation: Operation,
    expectedURL: string,
    readers: typeof pageReaders,
    readControls: typeof inspectControls,
    normalize: typeof placeKey,
    helpers: Parameters<typeof inspectControls>[3],
    embedded: boolean,
    outerPosting?: string,
    protect?: typeof privacy,
) {
    if (location.href !== expectedURL || location.protocol !== "https:") {
        return null;
    }
    if (operation.action === "observe") {
        const state = globalThis as typeof globalThis & { pageChanges?: { dirty: boolean; sampled: number } };
        if (!state.pageChanges) {
            const changes = (state.pageChanges = { dirty: true, sampled: 0 } as { dirty: boolean; sampled: number });
            const invalidate = () => {
                changes.dirty = true;
            };
            new MutationObserver(invalidate).observe(document, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: [
                    "class",
                    "hidden",
                    "style",
                    "disabled",
                    "aria-hidden",
                    "aria-label",
                    "open",
                    "type",
                    "role",
                ],
            });
            document.addEventListener("input", invalidate, true);
            document.addEventListener("change", invalidate, true);
        }
        const changes = state.pageChanges;
        if (!embedded && !operation.force && !changes.dirty && performance.now() - changes.sampled < 3000) {
            return "unchanged";
        }
        changes.dirty = false;
        changes.sampled = performance.now();
    }
    const context = readers.classifyPage();
    if (operation.action === "overview") {
        return readers.overviewEvidence(
            context,
            operation.route,
            operation.form,
            readers.readPosting,
            readers.jobLinks(readers.trackingOnly),
        );
    }
    const blocked = ["sign-in", "register", "verify", "submitted"].includes(context.kind);
    let child: string | undefined;
    if (!embedded && context.kind === "ordinary" && operation.action !== "detect" && operation.action !== "job") {
        const frames = Array.from(context.area.querySelectorAll("iframe[src]")).filter((frame) => {
            if (
                !(frame instanceof HTMLIFrameElement) ||
                !frame.src.startsWith("https://") ||
                frame.closest("[hidden],[inert],[aria-hidden=true]") ||
                frame.clientWidth < 200 ||
                frame.clientHeight < 100 ||
                !frame.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            ) {
                return false;
            }
            const target = new URL(frame.src);
            return (
                (target.origin === location.origin &&
                    /career|job|application|apply/i.test(target.pathname + frame.title)) ||
                /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com)$/.test(
                    target.hostname,
                )
            );
        });
        if (frames.length === 1) {
            child = (frames[0] as HTMLIFrameElement).src;
        }
    }

    const entry = () =>
        !embedded && !child && context.kind === "ordinary"
            ? readers.findEntry(context, readers.jobLinks(readers.trackingOnly))
            : undefined;
    if (operation.action === "entry") {
        const link = entry();
        return (
            link && {
                ...link,
                referrer: document.referrer && new URL(document.referrer).hostname,
                posting: readers.readPosting(),
                document: context.key,
            }
        );
    }
    if (operation.action === "observe") {
        const signedIn = Array.from(document.querySelectorAll<HTMLElement>("a,button,[role=menuitem]")).some(
            (e) =>
                e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
                /^(sign out|log ?out|退出登录)$/i.test((e.textContent || e.getAttribute("aria-label") || "").trim()),
        );
        const memory = globalThis as typeof globalThis & { answerChanges?: Map<string, unknown> };
        const changes = Array.from(memory.answerChanges?.values() ?? []);
        memory.answerChanges?.clear();
        return {
            child,
            changes,
            kind: context.kind,
            document: context.key,
            method: "method" in context ? context.method : undefined,
            signedIn,
            entry: !!entry(),
            posting: blocked ? null : readers.readPosting(),
        };
    }
    if (blocked) {
        return null;
    }
    if (child) {
        return { child, posting: readers.readPosting() };
    }
    if (operation.action === "detect") {
        return readers.readPosting();
    }
    if (operation.action === "job") {
        return readers.readJobText();
    }
    if (embedded && context.kind !== "application" && context.kind !== "step") {
        return null;
    }
    return readControls(
        operation,
        context,
        normalize,
        helpers,
        outerPosting ?? readers.readPosting()?.description,
        protect,
    );
}

export function inspectPage(contents: WebContents, operation: Operation) {
    const url = contents.getURL();
    if (!url.startsWith("https://") || contents.isLoadingMainFrame()) {
        throw new Error("No active document");
    }
    const readOnly = ["observe", "detect", "job", "entry", "overview"].includes(operation.action);
    const code = (target: string, embedded = false, posting?: string) =>
        "(" +
        inspect.toString() +
        ")(" +
        JSON.stringify(operation) +
        "," +
        JSON.stringify(target) +
        "," +
        serializedReaders +
        "," +
        (readOnly ? "null" : inspectControls.toString()) +
        "," +
        (readOnly ? "null,null" : placeKey.toString() + "," + controlHelpers) +
        "," +
        embedded +
        "," +
        JSON.stringify(posting) +
        (operation.action === "scan" || operation.action === "fill" ? "," + privacy.toString() : "") +
        ")";
    function checkScan(result: unknown) {
        if (
            operation.action === "scan" &&
            result !== null &&
            result !== undefined &&
            (typeof result !== "object" || !("fields" in result) || !Array.isArray(result.fields))
        ) {
            throw new Error("Invalid application field scan");
        }
    }
    return contents.executeJavaScriptInIsolatedWorld(1001, [{ code: code(url) }]).then((raw) => {
        if (!raw?.child) {
            checkScan(raw);
            return raw;
        }
        const { child, ...top } = raw;
        return inspectChild(contents, url, child, code(child, true, top.posting?.description))
            .catch(() => null)
            .then((result) => {
                if (operation.action === "observe") {
                    if (!result || result === "unchanged" || result.kind === "ordinary") {
                        return top;
                    }
                    return {
                        ...top,
                        kind: result.kind,
                        frame: new URL(child).host,
                        changes: result.changes,
                        document: top.document + "/" + result.document,
                        posting: ["application", "step"].includes(result.kind) ? (top.posting ?? result.posting) : null,
                    };
                }
                checkScan(result);
                if (operation.action === "scan" && result) {
                    return { ...result, frame: new URL(child).host };
                }
                return result;
            });
    });
}
