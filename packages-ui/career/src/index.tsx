/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Index
 */

import type { CareerAPI, CareerProfile } from "@get-hired/career-profile";
import type { Preferences } from "@get-hired/career-profile";
import { type ResumeVersion } from "@get-hired/career-profile/resume";
import { Check } from "lucide-react";
import { lazy, Suspense, useDeferredValue, useEffect, useState } from "react";
import { Preview } from "./highlights.tsx";
import { DetailsEditor } from "./overview.tsx";
import { ProfileHome } from "./profile/home.tsx";
import { ProfileHeading } from "./profile/heading.tsx";
import { ExperienceBrowser } from "./profile/experience-browser.tsx";
import { useImport } from "./profile/use-import.ts";
import { useProfile } from "./profile/use-profile.ts";
import type { ContactInfo, SavedAnswers } from "./state.ts";
import { TagLibrary } from "./tags.tsx";
import "./career.css";

const Resumes = lazy(() => import("./resumes.tsx"));
const ResumeImport = lazy(() => import("./import.tsx"));

function usePreferences(career: Pick<CareerAPI, "preferences" | "savePreferences">) {
    const [preferences, setPreferences] = useState<Preferences | null>();
    const [attempt, retry] = useState(0);
    useEffect(() => {
        let active = true;
        void career
            .preferences()
            .catch(() => null)
            .then((result) => {
                if (active) {
                    setPreferences(result);
                }
            });
        return () => {
            active = false;
        };
    }, [career, attempt]);
    const preferenceError = preferences === null && (
        <div role="alert" className="cp-alert">
            Could not read Sol preferences.
            <button
                type="button"
                onClick={() => {
                    setPreferences(undefined);
                    retry(attempt + 1);
                }}
            >
                Retry
            </button>
        </div>
    );
    async function savePreferences(next: Preferences) {
        if (!(await career.savePreferences(next))) {
            return false;
        }
        setPreferences(next);
        return true;
    }
    return { preferences: preferences ?? undefined, preferenceError, savePreferences };
}

export default function CareerWorkspace({
    career,
    chatProfile,
    answers,
    contactInfo,
    tailored,
    resumes,
    editorOpen,
    closeEditor,
}: {
    chatProfile?: CareerProfile | undefined;
    answers: SavedAnswers;
    career: CareerAPI;
    contactInfo: ContactInfo;
    tailored?: ResumeVersion | undefined;
    resumes: boolean;
    editorOpen: boolean;
    closeEditor: () => void;
}) {
    const { preferences, preferenceError, savePreferences } = usePreferences(career);
    const { importing, pending, openImport, leaveImport } = useImport(career);
    const session = useProfile(career, chatProfile, !!importing);
    const { profile, busy, asking, save, navigation, message, error } = session;
    const { view, browsing, filter, preview, show } = navigation;
    const failure = error && (
        <div className="cp-alert" role="alert">
            {session.errorMessage}
            {(!profile || error === "conflict") && (
                <button type="button" onClick={session.reload}>
                    Reload profile
                </button>
            )}
        </div>
    );
    // A direct visit to Resumes may finish reading the profile outside the navigation transition.
    const editorReady = useDeferredValue(editorOpen && !!preferences && !!profile, false);
    if (!profile) {
        return <article className="cp">{failure ?? <p role="status">Opening career profile…</p>}</article>;
    }

    const openingEditor = (
        <p className="cp" role="status">
            Opening resume editor…
        </p>
    );
    return (
        <>
            <div hidden={!resumes}>
                <Suspense fallback={openingEditor}>
                    {editorOpen && preferences && editorReady ? (
                        <Resumes
                            preferences={preferences}
                            savePreferences={savePreferences}
                            career={career}
                            profile={profile}
                            details={contactInfo.details}
                            active={resumes}
                            initial={tailored}
                            close={closeEditor}
                        />
                    ) : (
                        resumes && (preferenceError || openingEditor)
                    )}
                </Suspense>
            </div>
            <div hidden={resumes}>
                <Suspense
                    fallback={
                        <p className="cp" role="status">
                            Opening import…
                        </p>
                    }
                >
                    {importing && (
                        <ResumeImport
                            initialFolder={importing === "folder"}
                            career={career}
                            close={leaveImport}
                            finish={(next) => {
                                session.acceptImport(next);
                                void contactInfo.load();
                                leaveImport();
                            }}
                        />
                    )}
                </Suspense>
                <article hidden={!!importing} className={browsing ? "cp cp-browse" : "cp"} aria-busy={busy}>
                    <ProfileHeading
                        navigation={navigation}
                        heading={session.heading}
                        asking={asking}
                        busy={busy}
                        pending={pending}
                        openImport={(button, mode) => {
                            session.clearMessage();
                            openImport(button, mode);
                        }}
                    />
                    {failure}
                    {message && (
                        <div role="status" className="cp-imported">
                            <Check size={16} />
                            {message}
                        </div>
                    )}
                    <div hidden={view !== "home"}>
                        {preferenceError}
                        <ProfileHome
                            pending={pending}
                            profile={profile}
                            career={career}
                            answers={answers}
                            contactInfo={contactInfo}
                            preferences={preferences}
                            savePreferences={savePreferences}
                            navigation={navigation}
                            asking={asking}
                            toggleReview={session.toggleReview}
                            save={save}
                            busy={busy}
                        />
                    </div>
                    {view === "details" && <DetailsEditor info={contactInfo} close={session.closeDetails} />}
                    {view === "library" && (
                        <TagLibrary
                            key={profile.revision}
                            library={profile.tags}
                            facts={profile.facts}
                            preview={preview}
                            save={save}
                            busy={busy}
                            cancel={session.clearError}
                        />
                    )}
                    {view === "preview" && (
                        <Preview
                            profile={profile}
                            filter={filter}
                            show={(id, tag) => {
                                const entry = profile.experiences.find((candidate) => candidate.id === id);
                                if (entry) {
                                    show(entry.kind, id, tag);
                                }
                            }}
                        />
                    )}
                    {browsing && (
                        <ExperienceBrowser profile={profile} navigation={navigation} busy={busy} save={save} />
                    )}
                </article>
            </div>
        </>
    );
}
