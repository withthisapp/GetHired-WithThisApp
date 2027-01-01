/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Use Reminders
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { WorkspaceState } from "@get-hired/browser-core";
import { useState, useCallback, useRef, useEffect } from "react";
import type { ApplicationContext } from "../applications.ts";

export function useReminders(
    assistant: Pick<AssistantAPI, "track">,
    screen: WorkspaceState["screen"] | undefined,
    tracking: Pick<ApplicationContext["tracking"], "selected" | "select">,
) {
    const [due, countDue] = useState(0);
    const [today, setToday] = useState("");
    const latest = useRef(0);
    const refreshDue = useCallback(() => {
        const request = ++latest.current;
        const now = new Date();
        const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        setToday(day);
        void assistant
            .track({ action: "due", day })
            .then((result) => {
                if (latest.current === request && "due" in result) {
                    countDue(result.due);
                }
            })
            .catch(() => {});
    }, [assistant]);
    useEffect(() => {
        refreshDue();
        const timer = setInterval(refreshDue, 60000);
        return () => void clearInterval(timer);
    }, [refreshDue, screen]);
    const { selected: record, select } = tracking;
    const previousScreen = useRef(screen);
    useEffect(() => {
        if (previousScreen.current === "Applications" && screen !== "Applications") {
            select(undefined);
        }
        previousScreen.current = screen;
    }, [screen, select]);

    return { record, due, today, refreshDue };
}
