/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Files
 */

import type { ControlRuntime } from "./runtime.ts";
import type { createUpload } from "./upload.ts";

export function createFiles(runtime: ControlRuntime, upload: ReturnType<typeof createUpload>) {
    const { busy, failed, workdayGroup, success, receipt, attach } = upload;
    const { area, platform, applying, operation, visible, fields, count, identify, siteError, ids } = runtime;
    const files: { element: HTMLInputElement; label: string; required: boolean }[] = [];

    let workdayAttached = false;
    let workdayPending = false;
    function inspect(element: HTMLInputElement, label: string, meta: ReturnType<ControlRuntime["metadata"]>) {
        if (element.id === "cover_letter") {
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
                workdayAttached = true;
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
            visible(element.closest(".ashby-application-form-field-entry,.field") ?? element) &&
            /cover letter|portfolio/i.test(label) &&
            fields.length < 100
        ) {
            if (element.files?.length && (siteError || element.matches("[aria-invalid=true]"))) {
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
        }

        return undefined;
    }

    function finish() {
        let resumeAttached = workdayAttached;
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
                        count(required);
                    } else {
                        resumeAttached = true;
                    }
                } else if (group.querySelector(busy + "," + failed)) {
                    pendingUpload = true;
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
        if (files.length === 1) {
            const { element, label } = files[0]!;
            if (element.files?.length) {
                ids.delete(element);
            } else {
                resume = identify(element, JSON.stringify(["resume", label, element.accept]));
                if (operation.action === "upload" && !operation.letter && resume === operation.id) {
                    return attach(element, operation.pdf, "Resume.pdf");
                }
            }
        }
        return {
            resume,
            pendingUpload,
            resumeRequired: files.length === 1 && !!files[0]?.required,
            resumeAttached: !siteError && (resumeAttached || (files.length === 1 && !!files[0]?.element.files?.length)),
        };
    }
    return { inspect, finish, success };
}
