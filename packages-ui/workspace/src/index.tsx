/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Index
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, PageState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { CareerWorkspace } from "@get-hired/ui-career";
import { SettingsPage } from "@get-hired/ui-settings";
import { BrowserToolbar, Sidebar, SidebarToggle, type WorkspaceScreen } from "@get-hired/ui-browser";
import { ChevronRight, HardDrive, Monitor, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AssistantPanel } from "./assistant.tsx";
import { ManualChecks, Overview } from "./overview.tsx";
import { useResults } from "./results.ts";
import "./workspace.css";

export function Workspace({ browser, career, settings, assistant }: {
    browser: BrowserAPI; career: CareerAPI; settings: SettingsAPI; assistant: AssistantAPI;
}) {
    const [screen, setScreen] = useState<WorkspaceScreen>("Overview");
    const [visitedProfile, setVisitedProfile] = useState(false);
    const [page, setPage] = useState<PageState>();
    const [assisting, setAssisting] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const address = useRef<HTMLInputElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const ratings = useResults();
    const toggle = () => setCollapsed(value => !value);

    useEffect(() => browser.subscribe(setPage), [browser]);
    useEffect(() => browser.onShortcut(action => {
        if (action === "toggle-sidebar") toggle();
        if (action === "focus-address") {
            address.current?.focus();
            address.current?.select();
        }
    }), [browser]);
    useLayoutEffect(() => {
        const element = viewport.current!;
        const observer = new ResizeObserver(() => {
            const { left, top, width } = element.getBoundingClientRect();
            browser.setViewport(left, top, width);
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [browser]);

    return <div className={collapsed ? "gh-shell gh-compact" : "gh-shell"}>
        <Sidebar active={page?.site ?? null} browser={browser} screen={screen} onScreen={next => {
            if (next === "Career profile") setVisitedProfile(true);
            setScreen(next);
            browser.select(null);
        }}>
            {page?.site && <ManualChecks site={page.site} page={page} {...ratings}/>}
        </Sidebar>
        <main className={page?.site && assisting ? "gh-with-assistant" : undefined}>
            <header className="gh-bar">
                <SidebarToggle collapsed={collapsed} toggle={toggle} modifier={browser.modifier}/>
                {page?.site ?
                    <BrowserToolbar key={page.site + page.popup} browser={browser} page={page} address={address}/> :
                    <>
                        <span className="gh-crumb">Workspace <ChevronRight size={14}/> <strong>{screen}</strong></span>
                        <span className="gh-engine">{screen !== "Overview"
                            ? <><HardDrive size={15}/>Stored on this device</>
                            : <><Monitor size={15}/>Chromium {browser.versions.chromium}</>}</span>
                    </>}
                {page?.site && <button type="button" className="gh-assist-toggle" aria-pressed={assisting}
                    onClick={() => setAssisting(!assisting)}><Sparkles size={15}/>Assistant</button>}
            </header>
            <div className="gh-viewport" ref={viewport}>
                {!page?.site && screen === "Overview" && <Overview browser={browser} {...ratings}/>}
                {!page?.site && screen === "Settings" && <SettingsPage settings={settings}/>}
                {visitedProfile && <div hidden={!!page?.site || screen !== "Career profile"}>
                    <CareerWorkspace career={career}/>
                </div>}
            </div>
            {page?.site && assisting && <AssistantPanel key={page.site + page.url + page.popup + page.loading}
                assistant={assistant} loading={page.loading} close={() => setAssisting(false)}/>}
        </main>
    </div>;
}
