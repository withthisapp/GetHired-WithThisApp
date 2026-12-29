/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Index
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { Report } from "@get-hired/career-application";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { useDetails, useProfileChat, useSavedAnswers } from "@get-hired/ui-career/state";
import { BrowserToolbar, Environment, Sidebar, SidebarToggle } from "@get-hired/ui-browser";
import { ChevronRight, HardDrive, Sparkles } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useReminders } from "./tracker/use-reminders.ts";
import { useApplicationView, ApplicationView } from "./application/panel.tsx";
import { useApplications } from "./applications.ts";
import { useBrowserSession } from "./browser-session.ts";
import "./workspace.css";

const Settings = lazy(() => import("./settings.tsx"));
const Tracker = lazy(() => import("./tracker.tsx"));
const Tasks = lazy(() => import("./tasks.tsx"));
const ProfileChat = lazy(() => import("@get-hired/ui-career/chat"));
const CareerWorkspace = lazy(() => import("@get-hired/ui-career"));

export function Workspace({
    browser,
    career,
    settings,
    assistant,
}: {
    browser: BrowserAPI;
    career: CareerAPI;
    settings: SettingsAPI;
    assistant: AssistantAPI;
}) {
    const contactInfo = useDetails(career);
    const answers = useSavedAnswers(career);

    const session = useBrowserSession(browser);
    const { state, tasks, update, visitedProfile, editorOpen, setEditorOpen, drafts, launcher, address, viewport } =
        session;
    const [tailored, setTailored] = useState<Report["selection"]>();
    const chat = useProfileChat(career, launcher);
    const application = useApplications(
        assistant,
        state?.screen === "Browser" ? state.page : undefined,
        tasks,
        browser,
        state?.tabs,
    );

    const { record, due, today, refreshDue } = useReminders(assistant, state?.screen, application.tracking);
    const { toggle, details, showDetails, documentKey } = useApplicationView(
        state?.screen === "Browser" ? state.page : undefined,
        application,
        browser,
    );
    if (!state) {
        return null;
    }
    const { screen, collapsed, page } = state;
    const browsing = screen === "Browser";
    return (
        <div className={collapsed ? "gh-shell gh-compact" : "gh-shell"}>
            <Sidebar
                due={due}
                updateAvailable={update?.phase === "available" || update?.phase === "ready"}
                tasks={tasks}
                browser={browser}
                state={state}
            />
            <main>
                <header className="gh-bar">
                    <SidebarToggle
                        collapsed={collapsed}
                        toggle={() => void browser.toggleSidebar()}
                        modifier={browser.modifier}
                    />
                    {browsing ? (
                        page && (
                            <BrowserToolbar
                                key={page.pageId}
                                browser={browser}
                                page={page}
                                address={address}
                            />
                        )
                    ) : (
                        <>
                            <span className="gh-crumb">
                                <span>Workspace</span> <ChevronRight size={14} /> <strong>{screen}</strong>
                            </span>
                            <span className="gh-storage">
                                {screen === "Environment" ? (
                                    <>
                                        <Sparkles size={15} />
                                        Profile Agent · OpenAI
                                    </>
                                ) : (
                                    <>
                                        <HardDrive size={15} />
                                        Stored on this device
                                    </>
                                )}
                            </span>
                        </>
                    )}
                    {browsing && page && application.page && application.label && (
                        <button
                            type="button"
                            className="gh-assist-toggle"
                            ref={toggle}
                            aria-expanded={details}
                            aria-pressed={details}
                            onClick={() => void showDetails(!details)}
                        >
                            <Sparkles size={15} />
                            {application.label}
                        </button>
                    )}
                </header>
                <div
                    className="gh-viewport"
                    ref={viewport}
                >
                    {(screen === "Environment" || chat.active) && (
                        <div hidden={screen !== "Environment"}>
                            <Environment
                                browser={browser}
                                address={launcher}
                                send={chat.send}
                                busy={!!chat.busy}
                            >
                                {chat.active && (
                                    <Suspense fallback={<p role="status">Opening Profile Agent…</p>}>
                                        <ProfileChat chat={chat} />
                                    </Suspense>
                                )}
                            </Environment>
                        </div>
                    )}
                    <Suspense
                        fallback={
                            <p
                                role="status"
                                className="gh-loading"
                            >
                                Opening {screen}…
                            </p>
                        }
                    >
                        {screen === "Applications" && (
                            <Tracker
                                browser={browser}
                                assistant={assistant}
                                initial={record}
                                today={today}
                                refreshDue={refreshDue}
                            />
                        )}
                        {screen === "Settings" && (
                            <Settings
                                browser={browser}
                                settings={settings}
                                tasks={tasks}
                                update={update}
                            />
                        )}
                        {screen === "Background tasks" && (
                            <Tasks
                                browser={browser}
                                tasks={tasks}
                            />
                        )}
                    </Suspense>
                    <Suspense
                        fallback={
                            <p
                                role="status"
                                className="gh-loading"
                            >
                                Opening {screen}…
                            </p>
                        }
                    >
                        {visitedProfile && (
                            <div hidden={screen !== "Career profile" && screen !== "Resumes"}>
                                <CareerWorkspace
                                    chatProfile={chat.updated}
                                    answers={answers}
                                    career={career}
                                    contactInfo={contactInfo}
                                    tailored={tailored}
                                    resumes={screen === "Resumes"}
                                    editorOpen={editorOpen}
                                    closeEditor={() => {
                                        setTailored(undefined);
                                        setEditorOpen(false);
                                        browser.show("Career profile");
                                    }}
                                />
                            </div>
                        )}
                    </Suspense>
                </div>
                <Suspense fallback={null}>
                    {browsing &&
                        page &&
                        (application.form || application.autoOpen || application.openingPosting || details) && (
                            <ApplicationView
                                details={details}
                                showDetails={showDetails}
                                page={page}
                                application={application}
                                documentKey={documentKey}
                                browser={browser}
                                contactInfo={contactInfo}
                                drafts={drafts.current}
                                answers={answers}
                                career={career}
                                assistant={assistant}
                                tailor={(report) => {
                                    setTailored(report.selection);
                                    browser.show("Resumes");
                                }}
                            />
                        )}
                </Suspense>
            </main>
        </div>
    );
}
