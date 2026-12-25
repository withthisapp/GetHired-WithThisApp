/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Resumes
 */

import type { CareerProfile, Details } from "@get-hired/career-profile";
import { type Preferences } from "@get-hired/career-profile";
import { classic, type ResumeVersion, type ResumeAPI } from "@get-hired/career-profile/resume";
import { useState } from "react";
import { Preview } from "./preview.tsx";
import { Appearance } from "./resume/appearance.tsx";
import { ResumeContent } from "./resume/content.tsx";
import { VersionToolbar } from "./resume/toolbar.tsx";
import { useVersions } from "./resume/use-versions.ts";
import "./resumes.css";

export default function Resumes({
    career,
    preferences,
    savePreferences,
    profile,
    details,
    active,
    close,
    initial,
}: {
    savePreferences(next: Preferences): Promise<boolean>;
    career: Pick<ResumeAPI, "versions" | "saveVersion" | "removeVersion" | "suggestFit" | "renderResume" | "cancelFit">;
    preferences: Preferences;
    profile: CareerProfile;
    details?: Details | null | undefined;
    active: boolean;
    close: () => void;
    initial?: ResumeVersion | undefined;
}) {
    const editor = useVersions({ career, profile, preferences, initial, close, savePreferences });
    const { draft, change, busy } = editor;
    const [tab, setTab] = useState("Content");
    const design = draft.design ?? classic;
    return (
        <article className="cp rv">
            <VersionToolbar editor={editor} />
            <div className="rv-layout">
                <fieldset
                    disabled={busy}
                    className="cp-panel rv-list"
                >
                    <div className="rv-tabs">
                        {["Content", "Design"].map((t) => (
                            <button
                                type="button"
                                key={t}
                                aria-pressed={tab === t}
                                onClick={() => void setTab(t)}
                            >
                                {t}
                            </button>
                        ))}
                    </div>
                    {tab === "Design" && (
                        <Appearance
                            saveDesign={editor.saveDesign}
                            compact={!!draft.compactSkills}
                            value={design}
                            apply={(nextDesign) => void change({ design: nextDesign })}
                        />
                    )}
                    <div
                        hidden={tab !== "Content"}
                        className="rv-content"
                    >
                        <ResumeContent
                            profile={profile}
                            version={draft}
                            preferences={preferences}
                            change={change}
                        />
                    </div>
                </fieldset>
                {active && (
                    <Preview
                        career={career}
                        version={draft}
                        profile={profile}
                        details={details}
                        locked={busy}
                        change={change}
                    />
                )}
            </div>
        </article>
    );
}
