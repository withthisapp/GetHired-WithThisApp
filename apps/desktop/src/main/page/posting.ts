/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Page
 * @description Posting
 */

// Serialized for the isolated page world. Keep automatic detection distinct
// from a manual request to read the selection or the rest of the page.
export function readPosting() {
    // Automatic extraction never falls back to body text or the user's selection.
    const readable = (e: HTMLElement) =>
        !e.closest("form,[contenteditable],[hidden],[aria-hidden=true]") &&
        !e.querySelector("form,textarea,select,[contenteditable],input") &&
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).find(readable);
    const sufficient = (value: string) =>
        value.length >= 160 ||
        (value.length >= 80 && /responsibilit|requirements|qualifications|experience|职责|要求/i.test(value));
    const root =
        Array.from(
            document.querySelectorAll<HTMLElement>(
                '[itemprop="description"], #job-details, .jobs-description__content, #jobDescriptionText, ' +
                    '[data-automation-id="jobPostingDescription"], .job__description, .job-description, [data-testid="job-description"], ' +
                    ".posting-page .section-wrapper:not(.accent-section), .job-ad-description, .ashby-job-posting-brief-description, " +
                    '.ashby-job-posting-description, #overview .descriptionText, [data-qa="job-description"], .job__description-content, .job-post-description, #job-description, #jobDescription, [data-job-description]',
            ),
        ).find((e) => readable(e) && sufficient(e.innerText.trim())) ??
        Array.from(document.querySelectorAll<HTMLElement>("article,section")).find(
            (section) =>
                /^(job description|about (the|this) role|职位描述|岗位描述)$/i.test(
                    section.querySelector<HTMLElement>(":scope > h2, :scope > h3")?.innerText.trim() ?? "",
                ) && readable(section),
        );
    const heading =
        visible(
            '[itemprop="title"], .job-details-jobs-unified-top-card__job-title, ' +
                '[data-automation-id="jobPostingHeader"], .ashby-job-posting-heading, .posting-headline h2',
        ) ?? visible("h1");
    if (!root || !heading) {
        return null;
    }
    const title = heading.innerText.trim().replace(/\s+/g, " ").slice(0, 180);
    const host = location.hostname;
    let brand;
    if (host.endsWith(".lever.co") && document.title.endsWith(" - " + title)) {
        brand = document.title.slice(0, -title.length - 3);
    } else if (host.endsWith(".ashbyhq.com") && document.title.startsWith(title + " @ ")) {
        brand = document.title.slice(title.length + 3);
    } else if (host.endsWith(".greenhouse.io")) {
        brand = document.title.split(title + " at ")[1];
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
    const description = root.innerText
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
