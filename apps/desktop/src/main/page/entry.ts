/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Page
 * @description Entry
 */

import type { trackingOnly } from "@get-hired/career-application/route";
import type { classifyPage } from "../context.ts";
import type { readPosting } from "./posting.ts";

export function jobLinks(tracking: typeof trackingOnly) {
    return Array.from(document.links).filter(
        (a): a is HTMLAnchorElement =>
            a instanceof HTMLAnchorElement &&
            a.origin === location.origin &&
            !a.username &&
            !a.password &&
            !a.hasAttribute("download") &&
            !a.hash &&
            (!a.search || tracking(new URL(a.href).searchParams)) &&
            !!a.getClientRects().length &&
            !a.closest("form,[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable]") &&
            a.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    );
}

// Only follow a visible same-job GET link. Never delegate a URL, button
// click or form submission to the model.
export function findEntry(context: ReturnType<typeof classifyPage>, links: HTMLAnchorElement[]) {
    const base = location.pathname.replace(/\/$/, "");
    const matches = links.filter((a) => {
        const label = a.innerText.trim();
        if (!label || label.length > 120 || /submit|sign in|log in|register|finish|提交|登录/i.test(label)) {
            return false;
        }
        if (context.platform === "Lever") {
            return a.pathname === base + "/apply";
        }
        if (context.platform === "Ashby") {
            return a.pathname === base + "/application";
        }
        if (context.platform !== "Workday" || !base.includes("/job/")) {
            return false;
        }
        return (
            (a.pathname === base + "/apply" && a.dataset.automationId === "adventureButton") ||
            a.pathname === base.replace(/\/apply$/, "") + "/apply/applyManually"
        );
    });
    const link = matches.find((a) => a.pathname.endsWith("/applyManually")) ?? matches[0];
    if (link) {
        return {
            url: link.href,
            label: link.innerText.trim(),
            platform: context.platform,
            manual: link.pathname.endsWith("/applyManually"),
        };
    }

    return undefined;
}

// Runs in the isolated world on both ends of the lookup. A tab's tracking
// parameters are not part of its identity and never go to the background page.
export function overviewEvidence(
    context: ReturnType<typeof classifyPage>,
    route: string,
    form: string,
    read: typeof readPosting,
    links: HTMLAnchorElement[],
) {
    const visible = (element: HTMLElement) =>
        element.getClientRects().length &&
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        !element.closest("form,[inert],[hidden],[aria-hidden=true],[aria-disabled=true],[contenteditable]");
    const matches = (a: HTMLAnchorElement, target: string) => a.origin + a.pathname.replace(/\/+$/, "") === target;
    const application = new URL(form).origin + new URL(form).pathname.replace(/\/+$/, "");
    const ashby = context.platform === "Ashby";
    if (
        location.href === form &&
        (context.kind === "application" || (context.kind === "step" && context.platform === "Workday"))
    ) {
        // Lever and Workday expose the public route through their application path.
        if (context.platform === "Lever" || context.platform === "Workday") {
            return { document: context.key };
        }
        const headings = Array.from(document.querySelectorAll("h1")).filter(visible);
        const title = headings.length === 1 && headings[0]?.innerText.trim().replace(/\s+/g, " ");
        if (!title || !links.some((a) => matches(a, route))) {
            return;
        }
        if (
            ashby &&
            !links.some((a) => matches(a, application) && a.matches("[aria-current=page],[aria-selected=true]"))
        ) {
            return;
        }
        return { document: context.key, title, pageTitle: ashby ? document.title : undefined };
    }
    if (location.href !== route || context.kind !== "ordinary") {
        return;
    }
    const target = context.platform === "Workday" ? application.replace(/\/applyManually$/, "") : application;
    if (!links.some((a) => matches(a, target))) {
        return;
    }
    const posting = read();
    if (!posting) {
        return;
    }
    if (ashby) {
        const metadata = document.querySelectorAll('script[type="application/ld+json"]');
        if (metadata.length !== 1) {
            return;
        }
        const job = JSON.parse(metadata[0]!.textContent);
        if (
            job?.["@type"] !== "JobPosting" ||
            job.identifier?.value !== location.pathname.split("/").at(-1) ||
            typeof job.title !== "string" ||
            job.title.trim().replace(/\s+/g, " ") !== posting.title ||
            !posting.employer ||
            job.hiringOrganization?.name !== posting.employer ||
            document.title !== posting.title + " @ " + posting.employer
        ) {
            return;
        }
    }
    return { posting, pageTitle: document.title };
}
