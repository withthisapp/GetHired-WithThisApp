/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Browser Session
 */

import type { BrowserAPI, TaskState, UpdateState, WorkspaceState } from "@get-hired/browser-core";
import { startTransition, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DraftCache } from "./application/state.ts";

export function useBrowserSession(
    browser: Pick<BrowserAPI, "tasks" | "updates" | "subscribe" | "onShortcut" | "setViewport">,
) {
    const [update, setUpdate] = useState<UpdateState>();
    useEffect(() => browser.updates(setUpdate), [browser]);
    const [tasks, setTasks] = useState<TaskState>({ items: [], tabs: {}, paused: false, blockedUntil: 0, limit: 3 });
    useEffect(() => browser.tasks(setTasks), [browser]);
    const [state, setState] = useState<WorkspaceState>();
    const [visitedProfile, setVisitedProfile] = useState(false);
    const [editorOpen, setEditorOpen] = useState(false);
    const [panels, setPanels] = useState<Map<number, "open" | { dismissed: string }>>(() => new Map());
    const drafts = useRef<DraftCache>(new Map());
    const launcher = useRef<HTMLInputElement>(null);
    const address = useRef<HTMLInputElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const ready = !!state;
    useEffect(
        () =>
            browser.subscribe((next) => {
                const alive = new Set(next.tabs.map((tab) => tab.id));
                for (const id of drafts.current.keys()) {
                    if (!alive.has(id)) {
                        drafts.current.delete(id);
                    }
                }
                setPanels((previous) =>
                    [...previous.keys()].every((id) => alive.has(id))
                        ? previous
                        : new Map([...previous].filter(([id]) => alive.has(id))),
                );
                // Keep native tab changes immediate. Local navigation can wait for its
                // module without committing a short-lived Suspense fallback.
                if (next.screen === "Browser" || next.screen === "Environment") {
                    setState(next);
                } else {
                    startTransition(() => {
                        if (next.screen === "Career profile" || next.screen === "Resumes") {
                            setVisitedProfile(true);
                        }
                        if (next.screen === "Resumes") {
                            setEditorOpen(true);
                        }
                        setState(next);
                    });
                }
            }),
        [browser],
    );
    useEffect(() => {
        if (state?.screen === "Environment") {
            launcher.current?.focus();
        }
    }, [state?.screen]);
    useEffect(
        () =>
            browser.onShortcut(() => {
                const input = state?.screen === "Environment" ? launcher.current : address.current;
                input?.focus();
                input?.select();
            }),
        [browser, state?.screen],
    );
    useLayoutEffect(() => {
        const element = viewport.current;
        if (!element) {
            return;
        }
        const observer = new ResizeObserver(() => {
            const { left, top, width } = element.getBoundingClientRect();
            browser.setViewport(left, top, width);
        });
        observer.observe(element);
        return () => void observer.disconnect();
    }, [browser, ready]);

    return {
        state,
        tasks,
        update,
        visitedProfile,
        editorOpen,
        setEditorOpen,
        panels,
        setPanels,
        drafts,
        launcher,
        address,
        viewport,
    };
}
