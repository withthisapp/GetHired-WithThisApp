/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Use Application Indicator
 */

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ApplicationAction, ApplicationIndicator, BrowserAPI } from "@get-hired/browser-core";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { ApplicationContext } from "../applications.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { FormProps } from "./state.ts";
import { quickAnswers } from "./quick-answers.ts";

export function useApplicationIndicator({
    browser,
    assistant,
    form,
    pageId,
    application,
    status,
    visible,
    showDetails,
}: {
    browser: BrowserAPI;
    assistant: AssistantAPI;
    form: Pick<FormProps, "draft" | "details" | "answers">;
    pageId: number;
    application: ApplicationContext;
    status: ReturnType<typeof useAutofill>;
    visible: boolean;
    showDetails(open: boolean): void;
}) {
    const [expanded, expand] = useState(false);
    const [message, notify] = useState("");
    const [choices, setChoices] = useState<Record<string, string[]>>({});
    const [reading, setReading] = useState(false);
    const [writing, setWriting] = useState(false);
    const keys = useRef(new Map<string, string>());
    const last = useRef("");
    const { scan, fresh, retryable, advancing } = status;
    const { items, working, unavailable, hasDraft, title, detail } = status.state;
    const active = application.form && !visible;
    const list = active && expanded && !unavailable && !hasDraft && (!working || writing);
    const { draft, details, answers } = form;
    const review = useMemo(
        () =>
            list && scan ? quickAnswers(scan, { draft, details, answers }, application.materials, choices) : undefined,
        [list, scan, draft, details, answers, application.materials, choices],
    );
    let action: ApplicationIndicator["action"];
    if (working || (application.autofill && expanded)) {
        action = "pause";
    } else if (!unavailable && retryable) {
        action = "retry";
    }
    const locked = working || reading || writing || !fresh;

    useEffect(() => {
        if (advancing) {
            expand(false);
        }
        if (!active) {
            notify("");
            keys.current.clear();
            setChoices({});
        }
    }, [active, advancing]);

    useEffect(() => {
        if (!review?.menuIds.length || locked || application.formRun.busy) {
            return;
        }
        const ids = review.menuIds.slice(0, 6);
        void application.formRun.execute(async (signal) => {
            const result = await assistant.run({ action: "choices", ids }).catch(() => undefined);
            if (signal.aborted) {
                return;
            }
            setChoices((previous) => ({
                ...previous,
                ...Object.fromEntries(
                    ids.map((id) => [id, result?.kind === "choices" ? (result.options[id] ?? []) : []]),
                ),
            }));
        }, setReading);
    }, [application.formRun, assistant, locked, review]);

    const handle = useEffectEvent(async (id: number, command: ApplicationAction) => {
        if (id !== pageId || !active) {
            return;
        }
        if (command === "details") {
            return void showDetails(true);
        }
        if (command === "expand" || command === "collapse") {
            return void expand(command === "expand");
        }
        if (command === "pause" && action === "pause") {
            return void status.pause();
        }
        if (command === "retry" && action === "retry") {
            return void status.retry();
        }
        if (typeof command === "string" || !review || locked || application.formRun.busy) {
            return;
        }
        const ids = new Map<string, string>();
        for (const item of items) {
            const key = keys.current.get(item.id);
            if (key) {
                ids.set(key, item.id);
            }
        }
        if (command.action === "locate") {
            const target = ids.get(command.key);
            if (target) {
                await status.reveal(target);
            }
            return;
        }
        const edited = review.prepare(command.answers, ids);
        if (!edited) {
            return void notify("Check your answers or open details to review this form.");
        }
        notify("");
        setWriting(true);
        try {
            const issue = await status.applyEdits(edited);
            if (issue) {
                notify(issue);
            }
        } finally {
            setWriting(false);
        }
    });
    useEffect(() => browser.onApplicationAction((id, command) => void handle(id, command)), [browser]);
    useEffect(() => {
        if (!active) {
            return;
        }
        const questions = review
            ? items.map(({ id, label }) => {
                  const key = keys.current.get(id) ?? crypto.randomUUID();
                  keys.current.set(id, key);
                  return { key, label, ...review.question(id) };
              })
            : [];
        const view: ApplicationIndicator = {
            title,
            detail,
            expanded,
            questions,
            pending: list && locked,
            submitting: writing,
            message: expanded ? message : "",
            action,
        };
        const signature = JSON.stringify(view);
        if (last.current !== signature) {
            last.current = signature;
            browser.present(pageId, view);
        }
    });
    useLayoutEffect(() => {
        if (!active) {
            return;
        }
        return () => {
            last.current = "";
            browser.present(pageId, null);
        };
    }, [browser, pageId, active]);
}
