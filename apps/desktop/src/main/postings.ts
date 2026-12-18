/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Postings
 */

import { restorableURL } from "@get-hired/browser-navigation/url";
import { redact } from "@get-hired/agent-assistant";
import type { Posting } from "@get-hired/career-application";
import type { WebContents } from "electron";
import { createHash } from "node:crypto";
import { inspectPage } from "./page.ts";

export function identify(host: string, description: string) {
    return createHash("sha256")
        .update(host + "\n" + description.trim().replace(/\s+/g, " "))
        .digest("hex");
}

export const supported =
    /(^|\.)(linkedin\.com|indeed\.com|greenhouse\.io|lever\.co|myworkdayjobs\.com|myworkdaysite\.com|ashbyhq\.com|smartrecruiters\.com)$/;

export async function detect(page: WebContents): Promise<Posting | undefined> {
    const host = new URL(page.getURL()).hostname;
    const item = await inspectPage(page, { action: "detect" });
    return postingFor(host, item, page.getURL());
}

export function postingFor(
    host: string,
    item: Pick<Posting, "description" | "title" | "employer"> | null,
    url?: string,
): Posting | undefined {
    if (!item) {
        return;
    }
    const description = redact(item.description).slice(0, 16000);
    return { ...item, url: restorableURL(url), description, host, id: identify(host, description) };
}
