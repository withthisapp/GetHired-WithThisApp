/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Root
 * @description Index
 */

import type { BrowserAPI, PageState, TaskState, WorkspaceState } from "@get-hired/browser-core";
import { addressURL } from "@get-hired/browser-navigation/url";
import wordmark from "@get-hired/ui-brand/wordmark.svg?no-inline";
import { SudoButton } from "@sudoui-react/button/styled";
import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    CircleAlert,
    Clock3,
    BriefcaseBusiness,
    ListChecks,
    LoaderCircle,
    FileText,
    Globe2,
    House,
    PanelLeftClose,
    PanelLeftOpen,
    Plus,
    RotateCw,
    Settings,
    UserRound,
    X,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import "./browser.css";

export { Environment } from "./environment.tsx";

function TabIcon({ icon }: { icon?: string | undefined }) {
    const [failed, setFailed] = useState<string>();
    return icon && icon !== failed ? (
        <img
            src={icon}
            width="18"
            height="18"
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => void setFailed(icon)}
        />
    ) : (
        <Globe2 size={18} aria-hidden="true" />
    );
}

export function Sidebar({
    browser,
    state,
    tasks,
    updateAvailable,
    due,
}: {
    due: number;
    updateAvailable: boolean;
    browser: BrowserAPI;
    state: WorkspaceState;
    tasks: TaskState;
}) {
    const activeCount = tasks.items.filter((t) => t.status === "running" || t.status === "queued").length;
    const reminders = due ? due + (due === 1 ? " follow-up due" : " follow-ups due") : undefined;
    const queue = [tasks.paused && "Queue paused", activeCount && activeCount + " active or waiting"]
        .filter(Boolean)
        .join(" · ");
    const { tabs, screen, page } = state;
    const list = useRef<HTMLElement>(null);
    const newTab = useRef<HTMLButtonElement>(null);
    const dragging = useRef<number | undefined>(undefined);
    const [target, setTarget] = useState<number>();
    const active = page?.activeId;
    const focus = (index: number) => list.current?.querySelectorAll<HTMLButtonElement>(".gh-tab-link")[index]?.focus();
    const close = (index: number) => {
        if (!tabs[index]) {
            return;
        }
        if (tabs.length === 1) {
            newTab.current?.focus();
        } else {
            focus(index === tabs.length - 1 ? index - 1 : index + 1);
        }
        browser.tab({ action: "close", id: tabs[index].id });
    };
    useLayoutEffect(() => {
        list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
    }, [active]);

    return (
        <aside className="gh-sidebar">
            <img
                className="gh-brand"
                src={wordmark}
                width="363"
                height="319"
                alt="Get Hired with this app"
                title="get-hired.withthis.app"
            />
            <div className="gh-new">
                <button
                    type="button"
                    ref={newTab}
                    aria-label="New tab"
                    title={"New tab · " + browser.modifier + "T"}
                    aria-current={screen === "Environment" ? "page" : undefined}
                    onClick={() => void browser.show("Environment")}
                >
                    <Plus size={18} />
                    <span>New tab</span>
                    <kbd aria-hidden="true">{browser.modifier}T</kbd>
                </button>
            </div>
            <nav className="gh-tabs" ref={list} aria-label="Open tabs">
                {tabs.map(({ id, title, host, icon }, index) => {
                    const label = title || host || "New tab";
                    const status = tasks.tabs[id];
                    let Marker;
                    if (status === "completed") {
                        Marker = CheckCircle2;
                    } else if (status === "running") {
                        Marker = LoaderCircle;
                    } else if (status === "queued") {
                        Marker = Clock3;
                    } else {
                        Marker = CircleAlert;
                    }
                    let drop;
                    if (target === id && id !== dragging.current) {
                        drop = tabs.findIndex((t) => t.id === dragging.current) < index ? "after" : "before";
                    }
                    return (
                        <div
                            key={id}
                            className="gh-tab"
                            draggable
                            data-drop={drop}
                            onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("application/x-get-hired-tab", String(id));
                                dragging.current = id;
                            }}
                            onDragOver={(event) => {
                                if (dragging.current === undefined) {
                                    return;
                                }
                                event.preventDefault();
                                setTarget(id);
                            }}
                            onDrop={(event) => {
                                event.preventDefault();
                                if (dragging.current !== undefined) {
                                    browser.tab({ action: "move", id: dragging.current, target: id });
                                }
                            }}
                            onDragEnd={() => {
                                dragging.current = undefined;
                                setTarget(undefined);
                            }}
                        >
                            <button
                                type="button"
                                className="gh-tab-link"
                                aria-label={label}
                                aria-current={active === id ? "page" : undefined}
                                aria-description={[
                                    host,
                                    status && "Job preparation " + status,
                                    "Alt + Up or Down to reorder",
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                title={title && host ? title + "\n" + host : label}
                                onClick={() => void browser.tab({ action: "select", id })}
                                onAuxClick={(event) => {
                                    if (event.button === 1) {
                                        close(index);
                                    }
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === "Delete") {
                                        event.preventDefault();
                                        if (!event.repeat) {
                                            close(index);
                                        }
                                        return;
                                    }
                                    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
                                        return;
                                    }
                                    event.preventDefault();
                                    const next = index + (event.key === "ArrowDown" ? 1 : -1);
                                    if (!tabs[next]) {
                                        return;
                                    }
                                    if (event.altKey) {
                                        browser.tab({ action: "move", id, target: tabs[next].id });
                                    } else {
                                        focus(next);
                                    }
                                }}
                            >
                                {status && status !== "cancelled" ? (
                                    <Marker size={16} data-task={status} aria-label={"Job preparation " + status} />
                                ) : (
                                    <TabIcon icon={icon} />
                                )}
                                <span>
                                    <bdi>{label}</bdi>
                                    {title && host && title !== host && <small>{host}</small>}
                                </span>
                            </button>
                            <button
                                type="button"
                                className="gh-tab-close"
                                aria-label={"Close " + label}
                                aria-description={host}
                                title="Close tab"
                                onClick={() => void close(index)}
                            >
                                <X size={15} />
                            </button>
                        </div>
                    );
                })}
            </nav>
            <footer>
                <button
                    type="button"
                    aria-label="Applications"
                    aria-description={reminders}
                    title={reminders ?? "Applications"}
                    aria-current={screen === "Applications" ? "page" : undefined}
                    onClick={() => void browser.show("Applications")}
                >
                    <BriefcaseBusiness size={17} />
                    <span>Applications</span>
                    {due > 0 && <b className="gh-count">{due}</b>}
                </button>
                <button
                    type="button"
                    aria-label="Background tasks"
                    title={queue || "Background tasks"}
                    aria-description={queue || undefined}
                    aria-current={screen === "Background tasks" ? "page" : undefined}
                    onClick={() => void browser.show("Background tasks")}
                >
                    <ListChecks size={17} />
                    <span>Background tasks</span>
                    {(tasks.paused || activeCount > 0) && (
                        <b className="gh-count">{tasks.paused ? "Ⅱ" : activeCount}</b>
                    )}
                </button>
                <button
                    type="button"
                    aria-label="Career profile"
                    title="Career profile"
                    aria-current={screen === "Career profile" ? "page" : undefined}
                    onClick={() => void browser.show("Career profile")}
                >
                    <UserRound size={17} />
                    <span>Career profile</span>
                </button>
                <button
                    type="button"
                    aria-label="Resumes"
                    title="Resumes"
                    aria-current={screen === "Resumes" ? "page" : undefined}
                    onClick={() => void browser.show("Resumes")}
                >
                    <FileText size={17} />
                    <span>Resumes</span>
                </button>
                <button
                    type="button"
                    aria-label="Settings"
                    aria-description={updateAvailable ? "Update available" : undefined}
                    title={updateAvailable ? "Settings · Update available" : "Settings"}
                    aria-current={screen === "Settings" ? "page" : undefined}
                    onClick={() => void browser.show("Settings")}
                >
                    <Settings size={17} />
                    <span>Settings</span>
                    {updateAvailable && <b className="gh-count">Update</b>}
                </button>
            </footer>
        </aside>
    );
}

export function SidebarToggle({
    collapsed,
    toggle,
    modifier,
}: {
    collapsed: boolean;
    toggle: () => void;
    modifier: string;
}) {
    const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
    const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
    return (
        <span title={label + " · " + modifier + "\\"}>
            <SudoButton
                type="button"
                size="icon-sm"
                variant="ghost"
                className="gh-tool"
                aria-label={label}
                aria-expanded={!collapsed}
                onClick={toggle}
            >
                <Icon size={18} />
            </SudoButton>
        </span>
    );
}

export function BrowserToolbar({
    page,
    browser,
    address,
}: {
    page: PageState;
    browser: BrowserAPI;
    address: RefObject<HTMLInputElement | null>;
}) {
    const [draft, setDraft] = useState<string>();
    const [invalid, setInvalid] = useState(false);
    const error = page.error || (page.status && page.status >= 400 ? "HTTP " + page.status : undefined);
    const controls = [
        ["Back", ArrowLeft, "back", !page.back],
        ["Forward", ArrowRight, "forward", !page.forward],
        page.loading ? (["Stop", X, "stop", false] as const) : (["Reload", RotateCw, "reload", false] as const),
    ] as const;

    const getAddressStatus = () => {
        if (invalid) {
            return <small role="alert">Enter an HTTPS address</small>;
        }
        if (error) {
            return (
                <small role="status" title={error}>
                    {error}
                </small>
            );
        }
        return <kbd>{browser.modifier}L</kbd>;
    };
    return (
        <form
            className="gh-toolbar"
            onSubmit={(event) => {
                event.preventDefault();
                const url = addressURL(draft ?? page.url);
                if (!url) {
                    setInvalid(true);
                    return;
                }
                browser.navigate(url);
                address.current?.blur();
            }}
        >
            {controls.map(([label, Icon, command, disabled]) => (
                <span key={label} title={label}>
                    <SudoButton
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="gh-tool"
                        aria-label={label}
                        isDisabled={disabled}
                        onClick={() => void browser.command(command)}
                    >
                        <Icon size={17} />
                    </SudoButton>
                </span>
            ))}
            <span title="Environment">
                <SudoButton
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="gh-tool"
                    aria-label="Environment"
                    onClick={() => void browser.show("Environment")}
                >
                    <House size={17} />
                </SudoButton>
            </span>
            <div className="address">
                <Globe2 size={15} />
                <input
                    ref={address}
                    aria-label={page.popup ? "Popup address" : "Website address"}
                    aria-description={invalid ? "Enter an HTTPS address" : error}
                    aria-invalid={invalid}
                    spellCheck={false}
                    autoComplete="off"
                    value={draft ?? page.url}
                    onChange={(event) => {
                        setDraft(event.target.value);
                        setInvalid(false);
                    }}
                    onFocus={(event) => void event.target.select()}
                    onBlur={() => {
                        setDraft(undefined);
                        setInvalid(false);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                            event.currentTarget.blur();
                        }
                    }}
                />
                {getAddressStatus()}
            </div>
            {page.popup && (
                <SudoButton
                    type="button"
                    size="small"
                    variant="ghost"
                    className="gh-close"
                    onClick={() => void browser.command("close")}
                >
                    <X size={15} />
                    Close popup
                </SudoButton>
            )}
        </form>
    );
}
