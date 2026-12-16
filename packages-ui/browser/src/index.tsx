/**
 * @author GetHired Contributers
 * @package UI Browser
 * @namespace Root
 * @description Index
 */

import type { BrowserAPI, PageState } from "@get-hired/browser-core";
import { secureURL } from "@get-hired/browser-navigation/url";
import wordmark from "@get-hired/ui-brand/wordmark.svg?no-inline";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, ArrowRight, Globe2, House, PanelLeftClose, PanelLeftOpen, Plus,
    RotateCw, Settings, UserRound, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import "./browser.css";

export type WorkspaceScreen = "Browser" | "Career profile" | "Settings";

function TabIcon({ icon }: { icon?: string }) {
    const [failed, setFailed] = useState<string>();
    return icon && icon !== failed
        ? <img src={icon} width="18" height="18" alt="" draggable={false}
            referrerPolicy="no-referrer" onError={() => setFailed(icon)}/>
        : <Globe2 size={18} aria-hidden="true"/>;
}

export function Sidebar({ browser, page, screen, onScreen }: {
    browser: BrowserAPI;
    page?: PageState;
    screen: WorkspaceScreen;
    onScreen: (screen: WorkspaceScreen) => void;
}) {
    const list = useRef<HTMLElement>(null);
    const newTab = useRef<HTMLButtonElement>(null);
    const dragging = useRef<number | undefined>(undefined);
    const [target, setTarget] = useState<number>();
    const tabs = page?.tabs ?? [];
    const active = screen === "Browser" ? page?.activeId : undefined;
    const select = (id: number) => {
        browser.tab({ action: "select", id });
        onScreen("Browser");
    };
    const focus = (index: number) => list.current?.querySelectorAll<HTMLButtonElement>(".gh-tab-link")[index]?.focus();
    const close = (index: number) => {
        if (tabs.length === 1) newTab.current?.focus();
        else focus(index === tabs.length - 1 ? index - 1 : index + 1);
        browser.tab({ action: "close", id: tabs[index].id });
    };
    useLayoutEffect(() => {
        list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
    }, [active]);

    return <aside className="gh-sidebar">
        <img className="gh-brand" src={wordmark} width="363" height="319"
            alt="Get Hired with this app" title="get-hired.withthis.app"/>
        <div className="gh-new">
            <button type="button" ref={newTab} aria-label="New tab" title={"New tab · " + browser.modifier + "T"}
                onClick={() => { browser.tab({ action: "new" }); onScreen("Browser"); }}>
                <Plus size={18}/><span>New tab</span><kbd aria-hidden="true">{browser.modifier}T</kbd>
            </button>
        </div>
        <nav className="gh-tabs" ref={list} aria-label="Open tabs">
            {tabs.map(({ id, title, host, icon }, index) => {
                const label = title || host || "New tab";
                const drop = target === id && id !== dragging.current;
                return <div key={id} className="gh-tab" draggable
                    data-drop={drop ? (tabs.findIndex(t => t.id === dragging.current) < index ? "after" : "before") : undefined}
                    onDragStart={event => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("application/x-get-hired-tab", String(id));
                        dragging.current = id;
                    }}
                    onDragOver={event => {
                        if (dragging.current === undefined) return;
                        event.preventDefault();
                        setTarget(id);
                    }}
                    onDrop={event => {
                        event.preventDefault();
                        if (dragging.current !== undefined) browser.tab({ action: "move", id: dragging.current, target: id });
                    }}
                    onDragEnd={() => { dragging.current = undefined; setTarget(undefined); }}>
                    <button type="button" className="gh-tab-link" aria-label={label}
                        aria-current={active === id ? "page" : undefined}
                        title={title && host ? title + "\n" + host : label}
                        onClick={() => select(id)}
                        onAuxClick={event => { if (event.button === 1) close(index); }}
                        onKeyDown={event => {
                            if (event.key === "Delete") { event.preventDefault(); close(index); return; }
                            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                            event.preventDefault();
                            const next = index + (event.key === "ArrowDown" ? 1 : -1);
                            if (!tabs[next]) return;
                            if (event.altKey) browser.tab({ action: "move", id, target: tabs[next].id });
                            else focus(next);
                        }}>
                        <TabIcon icon={icon}/>
                        <span><bdi>{label}</bdi>{title && host && title !== host && <small>{host}</small>}</span>
                    </button>
                    <button type="button" className="gh-tab-close" aria-label={"Close " + label}
                        title="Close tab" onClick={() => close(index)}><X size={15}/></button>
                </div>;
            })}
        </nav>
        <footer>
            <button type="button" aria-label="Career profile" title="Career profile"
                aria-current={screen === "Career profile" ? "page" : undefined}
                onClick={() => onScreen("Career profile")}>
                <UserRound size={17}/><span>Career profile</span>
            </button>
            <button type="button" aria-label="Settings" title="Settings"
                aria-current={screen === "Settings" ? "page" : undefined}
                onClick={() => onScreen("Settings")}>
                <Settings size={17}/><span>Settings</span>
            </button>
        </footer>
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
    const error = page.error || (page.status && page.status >= 400 ? "HTTP " + page.status : undefined);
    const controls = [
        ["Back", ArrowLeft, "back", !page.back],
        ["Forward", ArrowRight, "forward", !page.forward],
        page.loading ? ["Stop", X, "stop", false] as const : ["Reload", RotateCw, "reload", false] as const,
        ["LinkedIn Jobs", House, "home", false],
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
                error ? <small role="status" title={error}>{error}</small> : <kbd>{browser.modifier}L</kbd>}
        </div>
        {page.popup && <SudoButton type="button" size="small" variant="ghost" className="gh-close"
            onClick={() => browser.command("close")}><X size={15}/>Close popup</SudoButton>}
    </form>;
}
