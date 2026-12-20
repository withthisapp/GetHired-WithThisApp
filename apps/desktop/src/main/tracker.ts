/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Tracker
 */

import { dialog, type BrowserWindow, type WebContents } from "electron";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { restorableURL } from "@get-hired/browser-navigation/url";
import { trackerCommand, type TrackerResult } from "@get-hired/career-application";
import { conflictingJob, differentJobs, externalJob } from "@get-hired/career-application/route";
import type { openCareerStore } from "@get-hired/career-storage";
import type { Preparation } from "./preparation.ts";

export function createTracker(
    active: () => WebContents | undefined,
    career: () => ReturnType<typeof openCareerStore>,
    preparation: Preparation,
    parent: BrowserWindow,
) {
    const bindings = new WeakMap<
        WebContents,
        {
            id: string;
            origin: string;
            external: string;
            document: string;
            jobId?: string | undefined;
            frame?: string | undefined;
        }
    >();
    function current(page: WebContents) {
        const snapshot = preparation.snapshot(page);
        const bound = bindings.get(page);
        if (!bound || !snapshot) {
            return;
        }
        const url = new URL(page.getURL());
        if (
            ["application", "step"].includes(snapshot.kind) &&
            bound.document === snapshot.document &&
            bound.origin === url.origin &&
            bound.frame === snapshot.frame &&
            !differentJobs(bound.external, externalJob(url)) &&
            (!snapshot.posting || bound.jobId === snapshot.posting.id)
        ) {
            return bound;
        }

        return undefined;
    }
    async function track(raw: unknown): Promise<TrackerResult> {
        try {
            const command = trackerCommand.parse(raw);
            const store = career();
            if (command.action === "attach") {
                const input = await dialog.showOpenDialog(parent, {
                    properties: ["openFile"],
                    filters: [{ name: "Resume PDF", extensions: ["pdf"] }],
                });
                if (input.canceled || !input.filePaths.length) {
                    return {};
                }
                const path = input.filePaths[0];
                if (!path) {
                    return {};
                }
                const info = await stat(path);
                if (!info.isFile() || info.size > 10_000_000) {
                    return { error: "Choose a PDF under 10 MB." };
                }
                const bytes = await readFile(path);
                if (bytes.subarray(0, 5).toString() !== "%PDF-") {
                    return { error: "Choose a PDF file." };
                }
                return store.tracker.attach(command.id, bytes, basename(path));
            }
            if ("source" in command) {
                command.source.url = restorableURL(command.source.url) ?? "";
            }
            if (command.action === "begin" || command.action === "confirm") {
                const page = active();
                const view = page && preparation.snapshot(page);
                if (!page || page.id !== command.pageId || !view) {
                    return { error: "Check the active page." };
                }
                const url = new URL(page.getURL());
                const { origin } = url;
                const external = externalJob(url);
                const bound = bindings.get(page);
                if (command.action === "confirm") {
                    if (
                        view.kind !== "submitted" ||
                        bound?.id !== command.id ||
                        bound.origin !== origin ||
                        differentJobs(bound.external, external) ||
                        bound.frame !== view.frame
                    ) {
                        return { error: "Check the confirmation and mark this application manually." };
                    }
                    bindings.delete(page);
                    return store.tracker.run(command);
                }
                if (!["application", "step"].includes(view.kind) || view.frame !== command.frame) {
                    return { error: "Check the active form." };
                }
                const jobId = command.source.jobId;
                if (conflictingJob(url, command.source.url)) {
                    return { error: "Check the active job before continuing." };
                }
                const result = store.tracker.run(command, jobId ? store.application(jobId)?.report : undefined);
                if (result.match && !result.error) {
                    bindings.set(page, {
                        id: result.match.id,
                        jobId,
                        origin,
                        external: external || (bound?.id === result.match.id ? bound.external : ""),
                        document: view.document,
                        frame: view.frame,
                    });
                }
                return result;
            }
            return store.tracker.run(
                command,
                command.action === "save" && command.source.jobId
                    ? store.application(command.source.jobId)?.report
                    : undefined,
            );
        } catch {
            return { error: "Could not update application history. Check your input and reload the record." };
        }
    }
    return { track, current };
}
