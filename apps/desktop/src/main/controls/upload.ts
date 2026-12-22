/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Upload
 */

import type { ControlRuntime } from "./runtime.ts";

export function createUpload(runtime: ControlRuntime) {
    const { area, platform, visible, headings, errorTitle, notify, wait, world, posting } = runtime;
    const busy = "[role=progressbar],[aria-busy=true]";
    const failed = "[role=alert],[aria-invalid=true]";
    function workdayGroup(element: HTMLInputElement) {
        if (platform !== "Workday" || !element.matches("[data-automation-id=file-upload-input-ref]")) {
            return;
        }
        const box = element.closest("[data-automation-id=attachments-FileUpload]");
        if (box?.querySelector('button[id$="resumeAttachments--attachments"][data-automation-id=select-files]')) {
            return box.closest<HTMLElement>("[data-automation-id^=formField]");
        }

        return undefined;
    }

    // Greenhouse replaces the input during an upload. A progress indicator
    // or a detached FileList is not a receipt from the live form.
    // Workday announces successful uploads with role=alert, just like failures.
    // Exempt only the exact live-region receipt in the current resume control.
    function success(node: Element) {
        if (
            platform !== "Workday" ||
            !node.matches("[role=alert][data-automation-id=ariaLiveMessage]") ||
            node.textContent.trim() !== "Resume.pdf: Successfully Uploaded!"
        ) {
            return false;
        }
        const input = node
            .closest("[data-automation-id^=formField]")
            ?.querySelector<HTMLInputElement>("input[type=file]");
        return !!input && !!workdayGroup(input)?.contains(node);
    }

    function rejected(group: Element) {
        return Array.from(group.querySelectorAll(failed)).some(
            (node) => node.matches("[aria-invalid=true]") || !success(node),
        );
    }

    function receipt(group: Element, name: string) {
        return (
            area.contains(group) &&
            visible(group) &&
            !group.querySelector(busy) &&
            !rejected(group) &&
            // Ashby puts SVG icons alongside the filename. Only HTML elements expose innerText.
            Array.from(group.querySelectorAll("*")).some(
                (node) => node instanceof HTMLElement && visible(node) && node.innerText.trim() === name,
            )
        );
    }

    function liveGroup(
        group: Element | null,
        documents: HTMLElement | null | undefined,
        label: string | null | undefined,
    ) {
        let current;
        if (group?.isConnected) {
            current = group;
        } else if (documents) {
            current = area
                .querySelector('button[id$="resumeAttachments--attachments"][data-automation-id=select-files]')
                ?.closest("[data-automation-id^=formField]");
        } else if (
            platform === "Greenhouse" &&
            (label === "upload-label-resume" || label === "upload-label-cover_letter")
        ) {
            current = area.querySelector('.file-upload[role=group][aria-labelledby="' + label + '"]');
        } else {
            current = null;
        }

        return current;
    }

    function fileControl(element: HTMLInputElement) {
        const documents = workdayGroup(element);
        const group =
            documents ??
            element.closest(
                ".file-upload[role=group],.ashby-application-form-field-entry,[data-automation-id=resumeUpload],[data-qa=resume-upload],.resume-upload,.application-question.resume",
            );
        return { documents, group };
    }
    // Lever keeps hidden labels for every outcome in the same control.
    function leverState(group: Element | null | undefined) {
        if (platform !== "Lever" || !group?.matches(".application-question.resume")) {
            return;
        }
        const shown = (selector: string) => Array.from(group.querySelectorAll(selector)).some(visible);
        if (shown(".resume-upload-failure,.resume-upload-oversize")) {
            return "review";
        }
        if (shown(".resume-upload-working")) {
            return "pending";
        }
        if (shown(".resume-upload-success")) {
            return "confirmed";
        }
        return undefined;
    }
    function status(element: HTMLInputElement, name: string) {
        const { documents, group } = fileControl(element);
        if (element.matches(":invalid,[aria-invalid=true]")) {
            return "review";
        }
        if (group && (group.querySelector(busy) || rejected(group))) {
            return "review";
        }
        if (
            documents &&
            receipt(documents, name) &&
            Array.from(documents.querySelectorAll("[role=alert]")).some(success)
        ) {
            return "confirmed";
        }
        const lever = name === "Resume.pdf" && leverState(group);
        if (lever) {
            return lever === "pending" ? "review" : lever;
        }
        return "selected";
    }
    async function attach(element: HTMLInputElement, pdf: string, name: string) {
        const originalURL = location.href;
        const { documents, group } = fileControl(element);
        const label = group?.getAttribute("aria-labelledby");
        if (group?.querySelector(busy) || (group && receipt(group, name))) {
            return false;
        }
        const bytes = Uint8Array.from(atob(pdf), (char) => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name, { type: "application/pdf" }));
        element.files = transfer.files;
        notify(element);
        let stable = 0;
        for (let i = 0; i < 60; i++) {
            await wait(200);
            if (
                headings().some(errorTitle) ||
                location.href !== originalURL ||
                world.fieldPosting !== posting ||
                !area.isConnected
            ) {
                return false;
            }

            const current = liveGroup(group, documents, label);
            // Workday updates its live region while uploading. Wait for the
            // filename and success message, without accepting an interim alert.
            if (documents) {
                if (
                    current &&
                    receipt(current, name) &&
                    Array.from(current.querySelectorAll("[role=alert]")).some(success)
                ) {
                    if (++stable >= 3) {
                        return "confirmed";
                    }
                } else {
                    stable = 0;
                }
                continue;
            }
            const lever = leverState(current);
            if (lever === "pending") {
                stable = 0;
                continue;
            }
            if (lever === "review" || (current && rejected(current))) {
                return false;
            }
            const selected =
                area.contains(element) &&
                !element.matches(":invalid,[aria-invalid=true]") &&
                element.files.length === 1 &&
                element.files[0]?.name === name &&
                element.files[0].size === bytes.length;
            if (!current && !selected) {
                return false;
            }
            if (!current?.querySelector(busy) && (selected || (current && receipt(current, name)))) {
                if (++stable >= 3) {
                    return selected ? status(element, name) : "selected";
                }
            } else {
                stable = 0;
            }
        }
        return false;
    }

    return { busy, failed, workdayGroup, success, receipt, status, attach };
}
