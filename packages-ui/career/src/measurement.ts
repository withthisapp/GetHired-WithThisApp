/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Measurement
 */

import type { CareerProfile, Details } from "@get-hired/career-profile";
import { compose, type ResumeVersion } from "@get-hired/career-profile/resume";
import { layout, lines, markup, type paginate } from "@get-hired/career-profile/layout";

export type Plan = ReturnType<typeof paginate>;

// Measure unscaled text inside an isolated stylesheet. Only escaped document rows
// enter the shadow tree. The app's typography and zoom controls never change wrapping.
export function measure(host: HTMLElement, version: ResumeVersion, profile: CareerProfile, details: Details) {
    const data = compose(version, profile, details);
    const rows = lines(data);
    if (!data.entries.length && !data.skills.size) throw new Error("Choose entries or skills to start your resume.");
    if (rows.length > 300) throw new Error("Reduce the selection to preview this resume.");
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const css = new CSSStyleSheet();
    root.adoptedStyleSheets = [css];
    root.innerHTML = "<article>" + rows.map(row => markup(row)).join("") + "</article>";
    const elements = Array.from(root.querySelectorAll("article > div"));
    const search = layout(rows, data);
    let step = search.next();
    while (!step.done) {
        css.replaceSync(step.value.css);
        step = search.next(elements.map(e => e.getBoundingClientRect().height));
    }
    const plan = step.value;
    css.replaceSync(plan.sheet.css);
    root.innerHTML = plan.pages.map(page => "<article>" + page.map(row => markup(row)).join("") + "</article>").join("");
    return plan;
}
