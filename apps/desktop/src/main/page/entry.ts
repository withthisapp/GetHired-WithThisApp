/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Page
 * @description Entry
 */

import type { classifyPage } from "../context.ts";

// Only follow a visible same-job GET link. Never delegate a URL, button
// click or form submission to the model.
export function findEntry(context: ReturnType<typeof classifyPage>) {
    const base = location.pathname.replace(/\/$/, "");
    const matches = Array.from(document.links).filter((a): a is HTMLAnchorElement => {
        if (
            !(a instanceof HTMLAnchorElement) ||
            !a.getClientRects().length ||
            a.closest("form,[hidden],[inert],[aria-hidden=true],[aria-disabled=true]") ||
            !a.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            a.origin !== location.origin ||
            a.username ||
            a.password ||
            a.download ||
            a.search ||
            a.hash
        ) {
            return false;
        }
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
