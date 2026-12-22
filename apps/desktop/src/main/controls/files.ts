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
    const { area, platform, applying, operation, visible, fields, count, identify, siteError, ids } = runtime;
    const files: { element: HTMLInputElement; label: string; required: boolean }[] = [];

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
    let resumeStatus: FileReceipt | undefined;
    let workdayPending = false;
    function inspect(element: HTMLInputElement, label: string, meta: ReturnType<ControlRuntime["metadata"]>) {
        if (
            element.id === "cover_letter" ||
            /^(?:(?:please )?upload (?:your |a )?)?cover letter(?: \((?:optional|required)\))?[.:*]*$/i.test(
                label.trim(),
            )
        ) {
            label = "Cover Letter";
        }
        const wrapperParent = element.closest(".file-upload__wrapper")?.parentElement;
        if (wrapperParent?.innerText.split("\n")[0]?.includes("*")) {
            meta.required = true;
        }
        const hint = [label, element.name, element.id, element.getAttribute("data-automation-id")].join(" ");
        const documents = workdayGroup(element);
        if (documents && applying && visible(documents)) {
            if (receipt(documents, "Resume.pdf")) {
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
        if (
            applying &&
            (visible(element) || Array.from(element.labels ?? []).some(visible) || (wrapper && visible(wrapper))) &&
            !element.closest("[hidden],[inert],[aria-hidden=true]") &&
            (!element.multiple || documents) &&
            (/resume|résumé|\bcv\b|简历/i.test(hint) || wrapper) &&
            !/cover|letter|photo|portfolio/i.test(hint) &&
            (!element.accept || /pdf|\*\/\*/i.test(element.accept))
        ) {
            files.push({ element, label: hint, required: meta.required });
        } else if (
            applying &&
            visible(
                element.closest(".ashby-application-form-field-entry,.field,.file-upload,.application-question") ??
                    element,
            ) &&
            /cover letter|portfolio/i.test(label) &&
            fields.length < 100
        ) {
            if (element.files?.length && (siteError || element.matches("[aria-invalid=true]"))) {
                if (/^cover letter$/i.test(label)) {
                    letterStatus = "review";
                }
                fields.push({
                    id: identify(element, "unverifiedFile"),
                    label,
                    ...meta,
                    kind: "file",
                    unverified: true,
                    siteOnly: true,
                    autocomplete: "",
                    options: [],
                });
            } else if (element.files?.length) {
                if (/^cover letter$/i.test(label)) {
                    letterStatus = upload.status(element, "Cover Letter.pdf");
                }
                count(meta.required);
            } else {
                const letter =
                    /^cover letter$/i.test(label) &&
                    !element.multiple &&
                    !wrapper &&
                    !element.closest("[hidden],[inert],[aria-hidden=true]") &&
                    !/resume|résumé|\bcv\b|photo|portfolio/i.test(hint) &&
                    (!element.accept || /pdf|\*\/\*/i.test(element.accept));
                const id = identify(element, JSON.stringify(["attachment", hint, element.accept, letter]));
                if (letter && operation.action === "upload" && operation.letter && operation.id === id) {
                    return attach(element, operation.pdf, "Cover Letter.pdf");
                }
                fields.push({
                    id,
                    label,
                    ...meta,
                    letter,
                    kind: "file",
                    autocomplete: "",
                    options: [],
                    siteOnly: true,
                });
            }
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
        let resume: string | undefined;
        if (files.length > 1) {
            for (const file of files) {
                if (file.required) {
                    manual(file.element, "Resume");
                }
            }
        }
        if (files.length === 1) {
            const { element, label } = files[0]!;
            if (element.files?.length) {
                ids.delete(element);
                resumeStatus = siteError ? "review" : upload.status(element, "Resume.pdf");
            } else {
                resume = identify(element, JSON.stringify(["resume", label, element.accept]));
                if (operation.action === "upload" && !operation.letter && resume === operation.id) {
                    return attach(element, operation.pdf, "Resume.pdf");
                }
            }
        }
        return {
            resume,
            pendingUpload: pendingUpload || resumeStatus === "review" || letterStatus === "review",
            letterStatus,
            resumeRequired: files.length === 1 && !!files[0]?.required,
            resumeStatus,
        };
    }
    return { inspect, finish, success };
}
