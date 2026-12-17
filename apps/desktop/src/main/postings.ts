/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Postings
 */

import { redact } from "@get-hired/agent-assistant";
import type { Posting } from "@get-hired/career-application";
import type { WebContents } from "electron";
import { createHash } from "node:crypto";
import { inspectPage } from "./page.ts";

export function identify(host: string, description: string) {
    return createHash("sha256").update(host + "\n" + description.trim().replace(/\s+/g, " ")).digest("hex");
}

export const supported = /(^|\.)(linkedin\.com|indeed\.com|greenhouse\.io|lever\.co|myworkdayjobs\.com|ashbyhq\.com|smartrecruiters\.com)$/;

export async function detect(page: WebContents): Promise<Posting | undefined> {
    const host = new URL(page.getURL()).hostname;
    const item = await inspectPage(page, { action: "detect" });
    return postingFor(host, item);
}

export function postingFor(host: string, item: Pick<Posting, "description" | "title" | "employer"> | null): Posting | undefined {
    if (!item) return;
    const description = redact(item.description).slice(0, 16000);
    return { ...item, description, host, id: identify(host, description) };
}
