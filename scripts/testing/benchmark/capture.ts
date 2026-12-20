/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Capture
 */

import { chromium } from "playwright";
import { sites, type Site } from "./samples.ts";

// Only retain the ancestors and attributes needed to locate reviewed controls.
// Never serialize the original page, input values, handlers, links or job text.
function project(site: Site) {
    const root = document.querySelector(site.root)!;
    const keep = new Set<Element>();
    const entries = new Map<Element, string>();
    const text = new Map<Element, string>();
    const include = (node: Element) => {
        for (let parent: Element | null = node; parent && root.contains(parent); parent = parent.parentElement) {
            keep.add(parent);
        }
    };
    for (const item of site.items) {
        const matches = root.querySelectorAll<HTMLElement>(item.selector);
        const node = matches[0];
        if (!node || matches.length !== 1) {
            throw new Error(item.key + " selector matches " + matches.length + " controls");
        }
        const wrapper = node.closest(".application-question,.ashby-application-form-field-entry");
        const label =
            item.kind === "navigation"
                ? node
                : (wrapper?.querySelector<HTMLElement>(".application-label,.ashby-application-form-question-title") ??
                  root.querySelector<HTMLElement>("label[for=" + CSS.escape(node.id) + "]"));
        if (
            !label ||
            label.innerText
                .replace(/[✱*＊]/g, "")
                .replace(/\s+/g, " ")
                .trim() !== item.label
        ) {
            throw new Error(item.key + " label changed");
        }
        include(node);
        include(label);
        entries.set(node, item.key);
        text.set(label, item.label + (/[✱*＊]/.test(label.innerText) ? " *" : ""));
        if (node instanceof HTMLSelectElement) {
            const options = Array.from(node.options)
                .filter((o) => o.value)
                .map((o) => o.text.trim());
            if (JSON.stringify(options) !== JSON.stringify(item.options)) {
                throw new Error(item.key + " options changed");
            }
        }
        if (node.matches("input[name=location]")) {
            for (const selector of ["input[type=hidden][name=selectedLocation]", ".dropdown-results"]) {
                const related = node.parentElement!.querySelector(selector);
                if (!related) {
                    throw new Error("Location binding changed");
                }
                include(related);
            }
        }
        if (item.kind === "radio") {
            for (const child of node.querySelectorAll("button,input[type=checkbox]")) {
                include(child);
                if (child instanceof HTMLButtonElement && /^(Yes|No)$/.test(child.innerText)) {
                    text.set(child, child.innerText);
                }
            }
        }
    }
    const allowedTags = new Set([
        "form",
        "div",
        "ul",
        "li",
        "span",
        "label",
        "input",
        "select",
        "button",
        "fieldset",
        "section",
        "main",
    ]);
    const attributes = new Set([
        "id",
        "for",
        "name",
        "type",
        "role",
        "required",
        "maxlength",
        "autocomplete",
        "tabindex",
        "aria-required",
        "aria-expanded",
        "aria-haspopup",
        "aria-pressed",
        "aria-invalid",
        "aria-autocomplete",
        "aria-labelledby",
        "aria-controls",
        "data-option",
        "data-automation-id",
        "data-qa",
    ]);
    function copy(node: Element) {
        const dest = document.createElement(allowedTags.has(node.localName) ? node.localName : "div");
        for (const { name, value } of Array.from(node.attributes)) {
            if (name === "class") {
                const retain = Array.from(node.classList).filter((s) =>
                    /^(?:input|field-wrapper|text-input-wrapper|input-wrapper|education--[\w-]+|select(?:__[\w-]+|-shell)?|application[-\w]+|ashby-application-[\w-]+|_required_\w+|dropdown-[\w-]+|opportunity-location|location-input|label)$/.test(
                        s,
                    ),
                );
                if (retain.length) {
                    dest.className = retain.map((s) => (s.startsWith("_required_") ? "_required_sample" : s)).join(" ");
                }
            } else if (attributes.has(name) && /^[a-z0-9_\[\]\- ]{0,84}$/i.test(value)) {
                dest.setAttribute(
                    name,
                    value.replace(
                        /[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/gi,
                        "sample-" +
                            site.items.findIndex((i) =>
                                node.closest(".ashby-application-form-field-entry")?.querySelector(i.selector),
                            ),
                    ),
                );
            }
        }
        if (entries.has(node)) {
            dest.dataset.sample = entries.get(node)!;
        }
        if (text.has(node)) {
            dest.textContent = text.get(node)!;
        }
        for (const child of node.children) {
            if (keep.has(child)) {
                dest.append(copy(child));
            }
        }
        return dest;
    }
    return copy(root).outerHTML;
}

const selected = sites.filter((s) => process.argv.slice(2).includes(s.id));
if (!selected.length) {
    throw new Error("Pass one or more reviewed sample IDs");
}
const browser = await chromium.launch({ chromiumSandbox: true, executablePath: chromium.executablePath() });
try {
    for (const site of selected) {
        const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
        try {
            const source = new URL(site.source);
            if (
                ![
                    "jobs.ashbyhq.com",
                    "job-boards.greenhouse.io",
                    "jobs.lever.co",
                    "workday.wd5.myworkdayjobs.com",
                ].includes(source.hostname) ||
                source.protocol !== "https:" ||
                source.search ||
                source.hash
            ) {
                throw new Error("Unapproved source");
            }
            await context.route("**/*", (route) => {
                const request = route.request();
                const url = new URL(request.url());
                const hosts = [
                    source.hostname,
                    "app.ashbyhq.com",
                    "cdn.ashbyprd.com",
                    "cdn.greenhouse.io",
                    "recruiting.cdn.greenhouse.io",
                    "greenhouse.io",
                    "wd5.myworkday.com",
                    "wd5.myworkdaycdn.com",
                    "wd5.myworkdayjobs.com",
                ];
                if (
                    url.protocol === "https:" &&
                    request.method() === "GET" &&
                    hosts.includes(url.hostname) &&
                    (request.resourceType() === "document"
                        ? request.url() === source.href
                        : ["script", "stylesheet", "fetch", "xhr", "other"].includes(request.resourceType()))
                ) {
                    return route.continue();
                }
                if (
                    site.platform === "Ashby" &&
                    request.method() === "POST" &&
                    url.href === "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting"
                ) {
                    const data = request.postDataJSON();
                    if (
                        data.operationName === "ApiJobPosting" &&
                        /^query ApiJobPosting\(/.test(data.query) &&
                        !data.query.includes("mutation")
                    ) {
                        return route.continue();
                    }
                }
                return route.abort();
            });
            const page = await context.newPage();
            const response = await page.goto(source.href, { waitUntil: "domcontentloaded", timeout: 20000 });
            if (!response?.ok() || page.url() !== source.href) {
                throw new Error("Unavailable public page");
            }
            await page.locator(site.root).first().waitFor({ state: "attached", timeout: 12000 });
            await page.locator(site.items[0]!.selector).first().waitFor({ state: "attached", timeout: 6000 });
            const markup = await page.evaluate(project, site);
            console.log(
                JSON.stringify({
                    id: site.id,
                    source: site.source,
                    captured: new Date().toISOString().slice(0, 10),
                    chromium: browser.version(),
                    markup,
                }),
            );
        } catch (error) {
            console.error(site.id, error instanceof Error ? error.message.split("\n")[0] : "capture failed");
            process.exitCode = 1;
        } finally {
            await context.close();
        }
    }
} finally {
    await browser.close();
}
