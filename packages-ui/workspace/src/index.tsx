/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Index
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, TaskState, UpdateState, WorkspaceState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { useDetails, useProfileChat, useSavedAnswers } from "@get-hired/ui-career/state";
import { BrowserToolbar, Environment, Sidebar, SidebarToggle } from "@get-hired/ui-browser";
import { ChevronRight, HardDrive, Sparkles } from "lucide-react";
import { lazy, startTransition, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApplications } from "./applications.ts";
import type { DraftCache } from "./application/state.ts";
import "./workspace.css";

const Settings = lazy(() => import("./settings.tsx"));
const Tracker = lazy(() => import("./tracker.tsx"));
const Tasks = lazy(() => import("./tasks.tsx"));
const loadAssistant = () => import("./assistant.tsx");
const loadAccounts = () => import("./accounts.tsx");
const AssistantPanel = lazy(loadAssistant);
const LoginPanel = lazy(() => loadAccounts().then(module => ({ default: module.LoginPanel })));
const ProfileChat = lazy(() => import("@get-hired/ui-career/chat"));
const CareerWorkspace = lazy(() => import("@get-hired/ui-career"));

export function Workspace({ browser, career, settings, assistant }: {
    browser: BrowserAPI; career: CareerAPI; settings: SettingsAPI; assistant: AssistantAPI;
}) {
    const contactInfo = useDetails(career);
    const answers = useSavedAnswers(career);
    const [update, setUpdate] = useState<UpdateState>();
    useEffect(() => browser.updates(setUpdate), [browser]);
    const [tasks, setTasks] = useState<TaskState>({ items: [], tabs: {}, paused: false, blockedUntil: 0, limit: 3 });
    useEffect(() => browser.tasks(setTasks), [browser]);
    const [state, setState] = useState<WorkspaceState>();
    const [tailored, setTailored] = useState<Report["selection"]>();
    const [visitedProfile, setVisitedProfile] = useState(false);
    const [editorOpen, setEditorOpen] = useState(false);
    const [panels, setPanels] = useState<Map<number, "open" | { dismissed: string }>>(() => new Map());
    const drafts = useRef<DraftCache>(new Map());
    const toggle = useRef<HTMLButtonElement>(null);
    const launcher = useRef<HTMLInputElement>(null);
    const chat = useProfileChat(career, launcher);
    const address = useRef<HTMLInputElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const ready = !!state;
    const application = useApplications(assistant, state?.screen === "Browser" ? state.page : undefined, tasks, browser, state?.tabs);

    const [due, countDue] = useState(0);
    const [today, setToday] = useState("");
    function refreshDue() {
        const now = new Date();
        const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        setToday(day);
        void assistant.track({ action: "due", day }).then(result => countDue(result.due ?? 0)).catch(() => { });
    }
    useEffect(() => {
        refreshDue();
        const timer = setInterval(refreshDue, 60000);
        return () => clearInterval(timer);
    }, [assistant, state?.screen]);
    const record = application.tracking.selected;
    const previousScreen = useRef(state?.screen);
    useEffect(() => {
        if (previousScreen.current === "Applications" && state?.screen !== "Applications") application.tracking.select(undefined);
        previousScreen.current = state?.screen;
    }, [state?.screen]);

    // Preload the active page's UI even when its panel has been dismissed.
    const kind = application.page?.kind;
    const posting = !!application.posting;
    const { login, label } = application;
    useEffect(() => {
        if (login) {
            void loadAccounts().catch(() => { });
        } else if (posting || kind === "application" || kind === "step") {
            void loadAssistant().catch(() => { });
            if (posting) void import("./application/materials.tsx").catch(() => { });
        }
    }, [kind, login, posting]);

    useEffect(() => browser.subscribe(next => {
        const alive = new Set(next.tabs.map(tab => tab.id));
        for (const id of drafts.current.keys()) if (!alive.has(id)) drafts.current.delete(id);
        setPanels(previous => [...previous.keys()].every(id => alive.has(id)) ? previous :
            new Map([...previous].filter(([id]) => alive.has(id))));
        // Keep native tab changes immediate. Local navigation can wait for its
        // module without committing a short-lived Suspense fallback.
        if (next.screen === "Browser" || next.screen === "Environment") setState(next);
        else startTransition(() => {
            if (next.screen === "Career profile" || next.screen === "Resumes") setVisitedProfile(true);
            if (next.screen === "Resumes") setEditorOpen(true);
            setState(next);
        });
    }), [browser]);
    useEffect(() => {
        if (state?.screen === "Environment") launcher.current?.focus();
    }, [state?.screen]);
    useEffect(() => browser.onShortcut(action => {
        if (action === "focus-address") {
            const input = state?.screen === "Environment" ? launcher.current : address.current;
            input?.focus();
            input?.select();
        }
    }), [browser, state?.screen]);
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
    const view = application.page;
    const documentKey = JSON.stringify([page?.pageId, page?.url, view?.document]);
    // A dialog can replace the posting without a navigation. Ignore observer
    // versions so routine DOM updates cannot reopen a dismissed panel.
    const target = application.form ? "form" : kind === "ordinary" ? application.posting?.id : undefined;
    const context = documentKey + ":" + target;
    const choice = page && panels.get(page.activeId);
    const assisting = choice === "open" || !!target && choice?.dismissed !== context;
    function setAssisting(open: boolean) {
        if (!page) return;
        const id = page.activeId;
        if (open) startTransition(() => setPanels(previous => new Map(previous).set(id, "open")));
        else {
            application.stopAutofill();
            setPanels(previous => new Map(previous).set(id, { dismissed: context }));
            toggle.current?.focus();
        }
    }
    return <div className={collapsed ? "gh-shell gh-compact" : "gh-shell"}>
        <Sidebar due={due} updateAvailable={update?.phase === "available" || update?.phase === "ready"} tasks={tasks} browser={browser} state={state} />
        <main className={browsing && assisting ? "gh-with-assistant" : undefined}>
            <header className="gh-bar">
                <SidebarToggle collapsed={collapsed} toggle={() => browser.toggleSidebar()} modifier={browser.modifier} />
                {browsing ?
                    page && <BrowserToolbar key={page.pageId} browser={browser} page={page} address={address} /> :
                    <>
                        <span className="gh-crumb">Workspace <ChevronRight size={14} /> <strong>{screen}</strong></span>
                        <span className="gh-storage">{screen === "Environment"
                            ? <><Sparkles size={15} />Profile Agent · OpenAI</>
                            : <><HardDrive size={15} />Stored on this device</>}</span>
                    </>}
                {browsing && page && <button type="button" className="gh-assist-toggle" ref={toggle} aria-expanded={assisting} aria-pressed={assisting}
                    onClick={() => setAssisting(!assisting)}><Sparkles size={15} />{label}</button>}
            </header>
            <div className="gh-viewport" ref={viewport}>
                {(screen === "Environment" || chat.active) && <div hidden={screen !== "Environment"}>
                    <Environment browser={browser} address={launcher} send={chat.send} busy={!!chat.busy}>
                        {chat.active && <Suspense fallback={<p role="status">Opening Profile Agent…</p>}>
                            <ProfileChat chat={chat} />
                        </Suspense>}
                    </Environment>
                </div>}
                <Suspense fallback={<p role="status" className="gh-loading">Opening {screen}…</p>}>
                    {screen === "Applications" && <Tracker browser={browser} assistant={assistant} initial={record}
                        today={today} refreshDue={refreshDue} />}
                    {screen === "Settings" && <Settings browser={browser} settings={settings} tasks={tasks} update={update} />}
                    {screen === "Background tasks" && <Tasks browser={browser} tasks={tasks} />}
                </Suspense>
                <Suspense fallback={<p role="status" className="gh-loading">Opening {screen}…</p>}>
                    {visitedProfile && <div hidden={screen !== "Career profile" && screen !== "Resumes"}>
                        <CareerWorkspace chatProfile={chat.updated} answers={answers} career={career} contactInfo={contactInfo} tailored={tailored}
                            resumes={screen === "Resumes"} editorOpen={editorOpen} closeEditor={() => {
                                setTailored(undefined);
                                setEditorOpen(false);
                                browser.show("Career profile");
                            }} />
                    </div>}
                </Suspense>
            </div>
            <Suspense fallback={<p className="gh-loading" role="status">Opening assistant…</p>}>
                {browsing && page && assisting && (login && view ?
                    <LoginPanel key={[view.document, view.kind, view.method, view.scope].join(":")} browser={browser} page={view} pageId={page.pageId}
                        title={application.materials?.report.title} email={contactInfo.details?.email} close={() => setAssisting(false)} /> :
                    !view ? <p className="gh-loading" role="status">{page.error || application.error || "Checking page…"}</p> :
                        <AssistantPanel key={documentKey} documentKey={documentKey} cache={drafts.current} tabId={page.activeId}
                            application={application} answers={answers} career={career} assistant={assistant} contactInfo={contactInfo} tailor={report => {
                                setTailored(report.selection);
                                browser.show("Resumes");
                            }} loading={page.loading} close={() => setAssisting(false)} />)}
            </Suspense>
        </main>
    </div>;
}
