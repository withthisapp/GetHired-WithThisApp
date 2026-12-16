/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Index
 */

import type { BrowserAPI, PageState } from "@get-hired/browser-core";
import { BrowserToolbar, Sidebar, SidebarToggle } from "@get-hired/ui-browser";
import { ChevronRight, Monitor } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ManualChecks, Overview } from "./overview.tsx";
import { useResults } from "./results.ts";
import "./workspace.css";

export function Workspace({ browser }: { browser: BrowserAPI }) {
    const [page, setPage] = useState<PageState>();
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
            const { left, top } = element.getBoundingClientRect();
            browser.setViewport(left, top);
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [browser]);

    return <div className={collapsed ? "gh-shell gh-compact" : "gh-shell"}>
        <Sidebar active={page?.site ?? null} browser={browser}>
            {page?.site && <ManualChecks site={page.site} page={page} {...ratings}/>}
        </Sidebar>
        <main>
            <header className="gh-bar">
                <SidebarToggle collapsed={collapsed} toggle={toggle} modifier={browser.modifier}/>
                {page?.site ?
                    <BrowserToolbar key={page.site + page.popup} browser={browser} page={page} address={address}/> :
                    <>
                        <span className="gh-crumb">Workspace <ChevronRight size={14}/> <strong>Overview</strong></span>
                        <span className="gh-engine"><Monitor size={15}/>Chromium {browser.versions.chromium}</span>
                    </>}
            </header>
            <div className="gh-viewport" ref={viewport}>
                {!page?.site && <Overview browser={browser} {...ratings}/>}
            </div>
        </main>
    </div>;
}
