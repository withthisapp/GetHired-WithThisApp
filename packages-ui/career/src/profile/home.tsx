/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Home
 */

import type { CareerProfile, CareerAPI, CareerChange } from "@get-hired/career-profile";
import type { Preferences } from "@get-hired/career-profile/resume";
import { ArrowRight } from "lucide-react";
import { PersonalInfo, Sections } from "../overview.tsx";
import { ProfileAgent } from "../questions.tsx";
import { ApplicationPreferences } from "../answers.tsx";
import type { ContactInfo, SavedAnswers } from "../state.ts";
import { ResumePreferences } from "../preferences.tsx";
import type { ProfileNavigation } from "./use-profile.ts";

export function ProfileHome({
    profile,
    career,
    answers,
    contactInfo,
    preferences,
    savePreferences,
    navigation,
    asking,
    toggleReview,
    save,
    busy,
}: {
    profile: CareerProfile;
    career: Pick<CareerAPI, "checkProfile" | "cancelProfileCheck">;
    answers: SavedAnswers;
    contactInfo: ContactInfo;
    preferences: Preferences | undefined;
    savePreferences(next: Preferences): Promise<boolean>;
    navigation: Pick<ProfileNavigation, "navigate" | "show" | "preview">;
    asking: boolean;
    toggleReview(open: boolean): void;
    save(change: CareerChange): void;
    busy: boolean;
}) {
    const { navigate, show, preview } = navigation;
    const confirmed = profile.facts.filter((f) => f.status === "confirmed");
    return (
        <>
            {!asking && (
                <>
                    {contactInfo.warning && <p role="alert">{contactInfo.warning}</p>}
                    <PersonalInfo
                        info={contactInfo}
                        edit={() => void navigate("details")}
                    />
                </>
            )}
            <div className={asking ? undefined : "cp-overview"}>
                {!asking && (
                    <Sections
                        profile={profile}
                        visit={(section) => {
                            if (section === "library") {
                                navigate("library");
                            } else {
                                show(section, profile.experiences.find((e) => e.kind === section)?.id);
                            }
                        }}
                    />
                )}
                <div>
                    {!asking && preferences && (
                        <ResumePreferences
                            value={preferences}
                            save={savePreferences}
                        />
                    )}
                    {!asking && <ApplicationPreferences answers={answers} />}
                    <ProfileAgent
                        profile={profile}
                        career={career}
                        open={asking}

                        toggle={toggleReview}
                        confirm={save}
                        busy={busy}
                    />
                    {!asking && (
                        <section className="cp-panel cp-summary">
                            <h2>Highlights</h2>
                            <p>
                                {profile.facts.length
                                    ? "Confirmed " + confirmed.length + " of " + profile.facts.length
                                    : "Add bullets to jobs and projects, then confirm them for resumes and answers."}
                            </p>
                            {!!confirmed.length && (
                                <>
                                    <p>
                                        {confirmed.filter((f) => f.starred).length} starred · AI prefers starred bullets
                                        when relevant.
                                    </p>
                                    <button
                                        type="button"
                                        className="cp-link"
                                        onClick={() => void preview()}
                                    >
                                        View confirmed highlights <ArrowRight size={15} />
                                    </button>
                                </>
                            )}
                        </section>
                    )}
                </div>
            </div>
        </>
    );
}
