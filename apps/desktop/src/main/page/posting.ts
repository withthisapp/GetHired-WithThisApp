/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Page
 * @description Posting
 */

// Serialized for the isolated page world. Keep automatic detection distinct
// from a manual request to read the selection or the rest of the page.
export function readPosting(source?: DocumentFragment) {
    const scope = source ?? document;
    const pageTitle = source ? (source.querySelector("title")?.textContent ?? "") : document.title;
    // Automatic extraction never falls back to body text or the user's selection.
    const readable = (e: HTMLElement) =>
        !e.closest("form,[contenteditable],[hidden],[aria-hidden=true]") &&
        !e.querySelector("form,textarea,select,[contenteditable],input") &&
        (!!source || e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const visible = (selector: string) => Array.from(scope.querySelectorAll<HTMLElement>(selector)).find(readable);
    const sufficient = (value: string) =>
        value.length >= 160 ||
        (value.length >= 80 && /responsibilit|requirements|qualifications|experience|职责|要求/i.test(value));
    // Some boards split the description across sibling sections next to the form.
    // Read only visible job sections and stop at the next unrelated heading or control.
    function sections() {
        const headings = Array.from(scope.querySelectorAll<HTMLElement>("h2,h3,[role=heading]")).filter(readable);
        const intro =
            /^(job description|about (the|this) (job|role|position)|role overview|the opportunity|职位描述|岗位描述)$/i;
        const related =
            /^(key |your |minimum |preferred |basic )?(responsibilities|qualifications|requirements|what you[’']ll do|what we[’']re looking for|what you bring|任职要求|岗位职责)$/i;
        const labels = headings.map((h) => h.innerText.trim().replace(/[:：]$/, ""));
        if (labels.filter((label) => intro.test(label)).length > 1) {
            return "";
        }
        const chunks: string[] = [];
        for (const [index, h] of headings.entries()) {
            const label = labels[index]!;
            if (!intro.test(label) && !related.test(label)) {
                continue;
            }
            const parts = [label];
            for (let node = h.nextElementSibling; node instanceof HTMLElement; node = node.nextElementSibling) {
                if (
                    !node.matches("p,ul,ol,div") ||
                    node.querySelector("h1,h2,h3,[role=heading],button,nav,aside,footer") ||
                    !readable(node)
                ) {
                    break;
                }
                parts.push(node.innerText.trim());
            }
            if (parts.length > 1) {
                chunks.push(parts.join("\n"));
            }
        }
        return chunks.length > 1 || labels.some((label) => intro.test(label)) ? chunks.join("\n") : "";
    }
    const root = Array.from(
        scope.querySelectorAll<HTMLElement>(
            '[itemprop="description"], #job-details, .jobs-description__content, #jobDescriptionText, ' +
                '[data-automation-id="jobPostingDescription"], .job__description, .job-description, [data-testid="job-description"], ' +
                ".posting-page .section-wrapper:not(.accent-section), .job-ad-description, .ashby-job-posting-brief-description, " +
                '.ashby-job-posting-description, #overview .descriptionText, [data-qa="job-description"], .job__description-content, .job-post-description, #job-description, #jobDescription, [data-job-description]',
        ),
    ).find((e) => readable(e) && sufficient(e.innerText.trim()));
    const heading =
        visible(
            '[itemprop="title"], .job-details-jobs-unified-top-card__job-title, ' +
                '[data-automation-id="jobPostingHeader"], .ashby-job-posting-heading, .posting-headline h2',
        ) ?? visible("h1");
    if (!heading) {
        return null;
    }
    const title = heading.innerText.trim().replace(/\s+/g, " ").slice(0, 180);
    const host = location.hostname;
    let brand;
    if (host.endsWith(".lever.co") && pageTitle.endsWith(" - " + title)) {
        brand = pageTitle.slice(0, -title.length - 3);
    } else if (host.endsWith(".ashbyhq.com") && pageTitle.startsWith(title + " @ ")) {
        brand = pageTitle.slice(title.length + 3);
    } else if (host.endsWith(".greenhouse.io")) {
        brand = pageTitle.split(title + " at ")[1];
    } else if (host.endsWith(".myworkdayjobs.com")) {
        brand = host.split(".")[0];
    } else {
        brand = undefined;
    }
    const employer =
        visible(
            '[itemprop="hiringOrganization"], .job-details-jobs-unified-top-card__company-name, ' +
                '[data-company-name], [data-testid="inlineHeader-companyName"], .company-name',
        )
            ?.innerText.trim()
            .slice(0, 300) ||
        brand?.trim().slice(0, 300) ||
        "";
    const section = Array.from(scope.querySelectorAll<HTMLElement>("article,section")).find(
        (item) =>
            /^(job description|about (the|this) role|职位描述|岗位描述)$/i.test(
                item.querySelector<HTMLElement>(":scope > h2, :scope > h3")?.innerText.trim() ?? "",
            ) && readable(item),
    );
    const description = (root?.innerText || sections() || section?.innerText || "")
        .trim()
        .replace(/[ \t]+/g, " ")
        .slice(0, 15000);
    if (!title || !sufficient(description)) {
        return null;
    }
    const city = visible(
        '[itemprop="jobLocation"],[data-automation-id="locations"],.posting-categories .location,.job__location,.location',
    )
        ?.innerText.trim()
        .slice(0, 240);
    return {
        title,
        employer,
        location: city,
        description: [title, employer, description].filter(Boolean).join("\n"),
    };
}

// Runs in the isolated application frame. Never navigate or import the public
// page into the live document. Require a verified link to this exact application.
export async function readPublicPosting(route: string, expected: string, read: typeof readPosting) {
    if (location.href !== expected || new URL(route).origin !== location.origin) {
        return null;
    }
    const response = await fetch(route, {
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        mode: "same-origin",
        signal: AbortSignal.timeout(3500),
    });
    if (!response.ok || response.url !== route || !response.headers.get("content-type")?.startsWith("text/html")) {
        return null;
    }
    const reader = response.body?.getReader();
    if (!reader) {
        return null;
    }
    const decoder = new TextDecoder();
    let html = "";
    while (true) {
        const { value, done } = await reader.read();
        if (done) {
            break;
        }
        html += decoder.decode(value, { stream: true });
        if (html.length > 1500000) {
            await reader.cancel();
            return null;
        }
    }
    const template = document.createElement("template");
    template.innerHTML = html + decoder.decode();
    const root = template.content;
    if (location.href !== expected) {
        return null;
    }
    // Ashby serves a client-rendered shell on the public route. Bind the
    // single public posting to both visible tabs and the current job heading.
    if (location.hostname === "jobs.ashbyhq.com" && location.origin + location.pathname === route + "/application") {
        const metadata = root.querySelectorAll('script[type="application/ld+json"]');
        const visible = (item: HTMLElement) =>
            item.getClientRects().length &&
            item.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            !item.closest("form,[inert],[hidden],[aria-hidden=true],[contenteditable]");
        const tabs = Array.from(document.links).filter(visible);
        const heading = Array.from(document.querySelectorAll("h1")).filter(visible);
        if (
            metadata.length === 1 &&
            heading.length === 1 &&
            tabs.some((tab) => tab.href === route) &&
            tabs.some(
                (tab) => tab.href === route + "/application" && tab.matches("[aria-current=page],[aria-selected=true]"),
            )
        ) {
            let job;
            try {
                job = JSON.parse(metadata[0]!.textContent);
            } catch {
                return null;
            }
            const title = heading[0]!.innerText.trim();
            const employer = job?.hiringOrganization?.name;
            if (
                job?.["@type"] !== "JobPosting" ||
                job.identifier?.value !== new URL(route).pathname.split("/").at(-1) ||
                !title ||
                title.length > 180 ||
                job.title !== title ||
                !employer ||
                typeof employer !== "string" ||
                employer.length > 300 ||
                document.title !== title + " @ " + employer ||
                root.querySelector("title")?.textContent !== document.title ||
                typeof job.description !== "string"
            ) {
                return null;
            }
            const body = document.createElement("template");
            body.innerHTML = job.description;
            body.content
                .querySelectorAll("script,style,form,iframe,noscript,svg,[hidden],[aria-hidden=true]")
                .forEach((node) => void node.remove());
            body.content.querySelectorAll("br,p,li,div").forEach((node) => void node.append("\n"));
            const description = body.content.textContent
                .trim()
                .replace(/[ \t]+/g, " ")
                .slice(0, 15000);
            if (description.length < 160) {
                return null;
            }
            const address = job.jobLocation?.address;
            const city = [address?.addressLocality, address?.addressRegion, address?.addressCountry]
                .filter((part) => typeof part === "string")
                .join(", ")
                .slice(0, 240);
            return {
                title,
                employer,
                description: [title, employer, description].join("\n"),
                location: city || undefined,
            };
        }
    }
    root.querySelectorAll(
        "script,style,noscript,svg,iframe,form,nav,footer,aside,[hidden],[inert],[aria-hidden=true],[contenteditable]",
    ).forEach((e) => void e.remove());
    const back = Array.from(root.querySelectorAll("a[href]")).some((a) => {
        const href = a.getAttribute("href")!;
        return URL.canParse(href, route) && new URL(href, route).href === location.origin + location.pathname;
    });
    if (!back) {
        return null;
    }
    root.querySelectorAll("br,p,li,div").forEach((e) => void e.append("\n"));
    return read(root);
}

export function readJobText() {
    const selection = getSelection()?.toString().trim();
    if (selection) {
        return selection.slice(0, 16000);
    }
    const root = document.querySelector("article, [itemprop=description], main, [role=main]") ?? document.body;
    const clone = root.cloneNode(true) as HTMLElement;
    clone
        .querySelectorAll(
            "form,input,textarea,select,button,nav,header nav,footer,aside,script,style,noscript,svg,[hidden],[aria-hidden=true],[contenteditable]",
        )
        .forEach((n) => void n.remove());
    clone.querySelectorAll("p,div,li,br,h1,h2,h3").forEach((n) => void n.append("\n"));
    return clone.textContent
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
        .trim()
        .slice(0, 16000);
}
