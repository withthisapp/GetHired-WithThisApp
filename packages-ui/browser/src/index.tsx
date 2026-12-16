/**
 * @author GetHired Contributers
 * @package UI Browser
 * @namespace Root
 * @description Index
 */

import { sites, type BrowserAPI, type PageState, type Site } from "@get-hired/browser-core";
import { secureURL } from "@get-hired/browser-navigation/url";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, ArrowRight, Globe2, House, LayoutGrid, PanelLeftClose, PanelLeftOpen,
    RotateCw, ShieldCheck, X } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import "./browser.css";

const monograms = { LinkedIn: "in", Indeed: "i", Workday: "w", Greenhouse: "g", Lever: "L", Ashby: "A" };

export function SiteMark({ name }: { name: Site }) {
    return <span className="gh-mark" data-site={name} aria-hidden="true">{monograms[name]}</span>;
}

function Brand() {
    return <div className="gh-brand">
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="var(--sidebar-primary)"/>
            <path d="M5 14.3 26.5 6 19 26l-4.2-7.7 7-8-9.3 6.7z" fill="#102f2f"/>
            <path d="m12.5 19 2.5 4.4-2.5 2z" fill="#256153"/>
        </svg>
        <span>Get Hired</span>
    </div>;
}

export function Sidebar({ active, browser, children }: {
    active: Site | null; browser: BrowserAPI; children: ReactNode;
}) {
    return <aside className="gh-sidebar">
        <Brand/>
        <nav aria-label="Workspace">
            <button type="button" aria-label="Overview" title="Overview" aria-current={!active ? "page" : undefined}
                onClick={() => browser.select(null)}>
                <LayoutGrid size={17}/><span>Overview</span>
            </button>
            <h2>Job sites</h2>
            {sites.map(({ name }, index) =>
                <button type="button" key={name} aria-label={name} aria-current={active === name ? "page" : undefined}
                    title={name + " · " + browser.modifier + (index + 1)} onClick={() => browser.select(name)}>
                    <SiteMark name={name}/><span>{name}</span>
                    <kbd aria-hidden="true">{browser.modifier}{index + 1}</kbd>
                </button>)}
        </nav>
        {children}
        <footer title="Local profile"><ShieldCheck size={17}/><span>Local profile</span></footer>
    </aside>;
}

export function SidebarToggle({ collapsed, toggle, modifier }: {
    collapsed: boolean; toggle: () => void; modifier: string;
}) {
    const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
    const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
    return <span title={label + " · " + modifier + "\\"}>
        <SudoButton type="button" size="icon-sm" variant="ghost" className="gh-tool"
            aria-label={label} aria-expanded={!collapsed} onClick={toggle}>
            <Icon size={18}/>
        </SudoButton>
    </span>;
}

export function BrowserToolbar({ page, browser, address }: {
    page: PageState; browser: BrowserAPI; address: RefObject<HTMLInputElement | null>;
}) {
    const [draft, setDraft] = useState<string>();
    const [invalid, setInvalid] = useState(false);
    const controls = [
        ["Back", ArrowLeft, "back", !page.back],
        ["Forward", ArrowRight, "forward", !page.forward],
        page.loading ? ["Stop", X, "stop", false] as const : ["Reload", RotateCw, "reload", false] as const,
        ["Site home", House, "home", false],
    ] as const;

    return <form className="gh-toolbar" onSubmit={event => {
        event.preventDefault();
        const input = (draft ?? page.url).trim();
        const url = secureURL(input.includes(":") ? input : "https://" + input);
        if (!url) { setInvalid(true); return; }
        browser.navigate(url);
        address.current?.blur();
    }}>
        {controls.map(([label, Icon, command, disabled]) => <span key={label} title={label}>
            <SudoButton type="button" variant="ghost" size="icon-sm" className="gh-tool"
                aria-label={label} isDisabled={disabled} onClick={() => browser.command(command)}>
                <Icon size={17}/>
            </SudoButton>
        </span>)}
        <div className="address">
            <Globe2 size={15}/>
            <input ref={address} aria-label="Website address" aria-invalid={invalid}
                spellCheck={false} autoComplete="off" value={draft ?? page.url}
                onChange={event => { setDraft(event.target.value); setInvalid(false); }}
                onFocus={event => event.target.select()}
                onBlur={() => { setDraft(undefined); setInvalid(false); }}
                onKeyDown={event => {
                    if (event.key === "Escape" && !event.nativeEvent.isComposing) event.currentTarget.blur();
                }}/>
            {invalid ? <small role="alert">Enter an HTTPS address</small> :
                <kbd>{browser.modifier}L</kbd>}
        </div>
        {page.popup && <SudoButton type="button" size="small" variant="ghost" className="gh-close"
            onClick={() => browser.command("close")}><X size={15}/>Close popup</SudoButton>}
    </form>;
}
