/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Application
 * @description Materials
 */

import type { WebContents } from "electron";
import type { openCareerStore } from "@get-hired/career-storage";
import type { CareerProfile } from "@get-hired/career-profile";
import { applicationHistory, type Application, type Posting } from "@get-hired/career-application";
import { redact, type Request, type Result } from "@get-hired/agent-assistant";
import { AssistantError, stale } from "@get-hired/agent-assistant/service";
import { restorableURL } from "@get-hired/browser-navigation/url";
import { detect, identify } from "../postings.ts";

type Store = ReturnType<typeof openCareerStore>;
type PreparationRequest = Extract<Request, { action: "analyze" }> | { action: "refresh" | "prepare"; jobId: string };

export async function preparationTarget(
    request: PreparationRequest,
    {
        page,
        store,
        automatic,
        host,
    }: { page: WebContents; store: Pick<Store, "posting">; automatic(): boolean; host: string },
): Promise<Posting> {
    const posting = request.action === "refresh" ? store.posting(request.jobId) : await detect(page);
    if (request.action === "prepare" && (!automatic() || !posting || posting.id !== request.jobId)) {
        throw new AssistantError(stale);
    }
    const description = request.action === "analyze" ? redact(request.text).slice(0, 16000) : posting?.description;
    if (description === undefined) {
        throw new AssistantError(stale);
    }
    const source = request.action === "analyze" ? request.source : undefined;
    const id = request.action === "refresh" ? request.jobId : identify(source?.host ?? host, description);
    return posting?.id === id
        ? posting
        : {
              id,
              description,
              host,
              title: "Application",
              employer: "",
              ...source,
              url: restorableURL(source?.url),
          };
}

export function materials(
    job: Application | undefined,
    store: Pick<Store, "revision" | "preferences" | "documentMemory">,
    snapshot: () => CareerProfile,
    check: () => void,
): Result {
    check();
    if (!job || job.report.selection.revision !== store.revision()) {
        throw new AssistantError("Reopen the job to prepare a current application.");
    }
    const currentProfile = snapshot();
    return {
        kind: "report",
        report: job.report,
        materials: {
            ...job,
            letter:
                job.letter?.context === redact(store.preferences().answerContext?.trim() ?? "")
                    ? job.letter
                    : undefined,
            styles: store.documentMemory({ ...job, title: job.report.title }, false, true).preferences,
            history: applicationHistory(currentProfile, job),
            skills: currentProfile.tags.filter((t) => job.report.selection.skills.includes(t.id)).map((t) => t.name),
        },
    };
}
