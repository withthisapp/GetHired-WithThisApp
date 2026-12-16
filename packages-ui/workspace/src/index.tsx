/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Index
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, WorkspaceState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { CareerWorkspace } from "@get-hired/ui-career";
import { SettingsPage } from "@get-hired/ui-settings";
import { BrowserToolbar, Environment, Sidebar, SidebarToggle } from "@get-hired/ui-browser";
import { ChevronRight, HardDrive, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AssistantPanel, useDetails } from "./assistant.tsx";
import "./workspace.css";

export function Workspace({ browser, career, settings, assistant }: {
    browser: BrowserAPI; career: CareerAPI; settings: SettingsAPI; assistant: AssistantAPI;
}) {
    const contactInfo = useDetails(career);
    const [state, setState] = useState<WorkspaceState>();
    const [visitedProfile, setVisitedProfile] = useState(false);
    const [assisting, setAssisting] = useState(false);
    const address = useRef<HTMLInputElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const ready = !!state;

    useEffect(() => browser.subscribe(next => {
        if (next.screen === "Career profile") setVisitedProfile(true);
        setState(next);
    }), [browser]);
    useEffect(() => browser.onShortcut(action => {
        if (action === "focus-address") {
            address.current?.focus();
            address.current?.select();
        }
    }), [browser]);
    useLayoutEffect(() => {
        const element = viewport.current;
        if (!element) return;
        const observer = new ResizeObserver(() => {
            const { left, top, width } = element.getBoundingClientRect();
            browser.setViewport(left, top, width);
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [browser, ready]);

    if (!state) return null;
    const { screen, collapsed, page } = state;
    const browsing = screen === "Browser";
    return <div className={collapsed ? "gh-shell gh-compact" : "gh-shell"}>
        <Sidebar browser={browser} state={state}/>
        <main className={browsing && assisting ? "gh-with-assistant" : undefined}>
            <header className="gh-bar">
                <SidebarToggle collapsed={collapsed} toggle={() => browser.toggleSidebar()} modifier={browser.modifier}/>
                {browsing ?
                    page && <BrowserToolbar key={page.pageId} browser={browser} page={page} address={address}/> :
                    <>
                        <span className="gh-crumb">Workspace <ChevronRight size={14}/> <strong>{screen}</strong></span>
                        <span className="gh-storage"><HardDrive size={15}/>Stored on this device</span>
                    </>}
                {browsing && page && <button type="button" className="gh-assist-toggle" aria-pressed={assisting}
                    onClick={() => setAssisting(!assisting)}><Sparkles size={15}/>Assistant</button>}
            </header>
            <div className="gh-viewport" ref={viewport}>
                {screen === "Environment" && <Environment browser={browser} address={address}/>}
                {screen === "Settings" && <SettingsPage settings={settings}/>}
                {visitedProfile && <div hidden={screen !== "Career profile"}>
                    <CareerWorkspace career={career} refreshDetails={contactInfo.load}/>
                </div>}
            </div>
            {browsing && page && assisting && <AssistantPanel key={[page.pageId, page.url, page.loading].join(":")}
                assistant={assistant} contactInfo={contactInfo} loading={page.loading} close={() => setAssisting(false)}/>}
        </main>
    </div>;
}
