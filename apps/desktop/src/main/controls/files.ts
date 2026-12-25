/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Files
 */

import type { FileReceipt } from "@get-hired/agent-assistant";
import type { ControlRuntime } from "./runtime.ts";
import type { createUpload } from "./upload.ts";

export function createFiles(runtime: ControlRuntime, upload: ReturnType<typeof createUpload>) {
    const { busy, failed, workdayGroup, success, receipt, attach } = upload;
    const { area, platform, applying, operation, visible, fields, count, identify, siteError } = runtime;
    function manual(element: HTMLInputElement, label: string) {
        const invalid = element.matches("[aria-invalid=true],:invalid");
        if (element.files?.length && !invalid && !siteError) {
            count(true);
        } else if (fields.length < 100) {
            fields.push({
                id: identify(element, JSON.stringify(["requiredFile", label])),
                label: label.slice(0, 120) || "Required attachment",
                required: true,
                kind: "file",
                siteOnly: true,
                options: [],
                autocomplete: "",
                unverified: !!element.files?.length,
            });
        }
    }
    let letterStatus: FileReceipt | undefined;
    let resumeRequired = false;
    let resumeStatus: FileReceipt | undefined;
    let workdayPending = false;
    function inspect(element: HTMLInputElement, label: string, meta: ReturnType<ControlRuntime["metadata"]>) {
        const wrapperParent = element.closest(".file-upload__wrapper")?.parentElement;
        if (wrapperParent?.innerText.split("\n")[0]?.includes("*")) {
            meta.required = true;
        }
        const hint = [label, element.name, element.id, element.getAttribute("data-automation-id")].join(" ");
        const documents = workdayGroup(element);
        if (documents && applying && visible(documents)) {
            if (receipt(documents, "Resume.pdf")) {
                resumeRequired = meta.required;
                resumeStatus = upload.status(element, "Resume.pdf");
                if (resumeStatus === "review") {
                    workdayPending = true;
                }
                return;
            }
            if (
                documents.querySelector(busy + "," + failed) ||
                element.files?.length ||
                /\.(pdf|docx?|rtf|txt)\b/i.test(documents.innerText)
            ) {
                workdayPending = true;
                return;
            }
            meta.required ||= /\*|\brequired\b/i.test(documents.innerText);
        }
        const wrapper =
            documents ??
            element.closest('[data-automation-id="resumeUpload"],.resume-upload,[data-qa="resume-upload"]');
        const container =
            wrapper ?? element.closest(".ashby-application-form-field-entry,.field,.file-upload,.application-question");
        const exposed =
            visible(element) || Array.from(element.labels ?? []).some(visible) || (container && visible(container));
        const publicLabel =
            label ||
            container?.querySelector("label,legend")?.textContent.trim() ||
            documents?.innerText.split("\n")[0]?.trim();
        if (
            applying &&
            exposed &&
            publicLabel &&
            fields.length < 100 &&
            !element.closest("[hidden],[inert],[aria-hidden=true]")
        ) {
            const selected = element.files?.[0];
            if (selected) {
                const invalid = siteError || element.matches("[aria-invalid=true],:invalid");
                const state = invalid ? "review" : upload.status(element, selected.name);
                if (selected.name === "Resume.pdf") {
                    resumeStatus = state;
                    resumeRequired = meta.required;
                    return;
                }
                if (selected.name === "Cover Letter.pdf") {
                    letterStatus = state;
                }
                if (invalid) {
                    manual(element, publicLabel);
                } else {
                    count(meta.required);
                }
                return;
            }
            const accept = element.accept;
            const pdf =
                publicLabel.length <= 500 &&
                (!element.multiple || !!documents) &&
                (!accept ||
                    accept
                        .split(",")
                        .some((t) =>
                            [".pdf", "application/pdf", "*/*", "application/*"].includes(t.trim().toLowerCase()),
                        ));
            const id = identify(element, JSON.stringify(["attachment", publicLabel, hint, accept, pdf, meta]));
            if (pdf && operation.action === "upload" && operation.id === id) {
                return attach(element, operation.pdf, operation.kind === "letter" ? "Cover Letter.pdf" : "Resume.pdf");
            }
            fields.push({
                id,
                label: publicLabel.slice(0, 500),
                ...meta,
                accept,
                pdf,
                kind: "file",
                autocomplete: "",
                options: [],
                siteOnly: true,
            });
        } else if (
            applying &&
            meta.required &&
            !element.closest("[hidden],[inert],[aria-hidden=true]") &&
            (visible(element) ||
                Array.from(element.labels ?? []).some(visible) ||
                visible(element.closest(".ashby-application-form-field-entry,.field,.file-upload") ?? element))
        ) {
            manual(element, label);
        }

        return undefined;
    }

    function finish() {
        let pendingUpload = workdayPending;
        if (platform === "Greenhouse" && applying) {
            for (const group of area.querySelectorAll(".file-upload[role=group]")) {
                if (!visible(group) || group.querySelector("input[type=file]")) {
                    continue;
                }
                const label = group.getAttribute("aria-labelledby");
                const letter = label === "upload-label-cover_letter";
                if (!letter && label !== "upload-label-resume") {
                    continue;
                }
                const required = group.matches("[aria-required=true]");
                if (receipt(group, letter ? "Cover Letter.pdf" : "Resume.pdf")) {
                    if (letter) {
                        letterStatus = "selected";
                        count(required);
                    } else {
                        resumeStatus = "selected";
                        resumeRequired = required;
                    }
                } else if (group.querySelector(busy + "," + failed)) {
                    pendingUpload = true;
                    if (letter) {
                        letterStatus = "review";
                    } else {
                        resumeStatus = "review";
                    }
                    if (letter && fields.length < 100) {
                        fields.push({
                            id: identify(group, "pendingLetter"),
                            label: "Cover Letter",
                            kind: "file",
                            required,
                            siteOnly: true,
                            unverified: true,
                            autocomplete: "",
                            options: [],
                        });
                    }
                }
            }
        }
        return {
            pendingUpload: pendingUpload || resumeStatus === "review" || letterStatus === "review",
            letterStatus,
            resumeRequired,
            resumeStatus,
        };
    }
    return { inspect, finish, success };
}
