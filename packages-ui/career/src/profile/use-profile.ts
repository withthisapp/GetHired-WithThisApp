/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Use Profile
 */

import type { CareerAPI, CareerChange, CareerFact, CareerProfile, EntryKind } from "@get-hired/career-profile";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

type View =
    | "home"
    | "facts"
    | "addExperience"
    | "editExperience"
    | "addFact"
    | "preview"
    | "library"
    | "details"
    | CareerFact;
const errors = {
    invalid: "Check the form fields and dates, then try again.",
    duplicateTag:
        "A name or alias is already in use within this type. Choose a unique name or remove the duplicate alias.",
    conflict: "This profile changed elsewhere. Copy any unsaved text before reloading.",
    unavailable: "Could not access local career data. Please try again.",
};

export function useProfile(
    career: Pick<CareerAPI, "read" | "update">,
    chatProfile: CareerProfile | undefined,
    importing: boolean,
) {
    const [profile, setProfile] = useState<CareerProfile>();
    const [selected, setSelected] = useState<string>();
    const [savedFact, setSavedFact] = useState<string>();
    const [kind, setKind] = useState<EntryKind>("work");
    const [filter, setFilter] = useState("");
    const [sourceTag, setSource] = useState<string>();
    const [view, setView] = useState<View>("home");
    const heading = useRef<HTMLHeadingElement>(null);
    const [asking, setAsking] = useState(false);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<keyof typeof errors>();
    useLayoutEffect(() => {
        if (view !== "home" && view !== "facts") {
            heading.current?.focus();
        }
    }, [view, selected, kind, savedFact]);

    function navigate(next: View) {
        setMessage("");
        setError(undefined);
        setView(next);
    }
    function home() {
        navigate("home");
        requestAnimationFrame(() => heading.current?.focus());
    }
    function show(section: EntryKind, id?: string, tag?: string) {
        if (view === "preview" || selected !== id || view === "home") {
            setSource(tag);
        }
        setSavedFact(undefined);
        setKind(section);
        setSelected(id);
        navigate(id ? "facts" : "addExperience");
    }
    function preview(tag = "") {
        setFilter(tag);
        navigate("preview");
    }

    function toggleReview(open: boolean) {
        setAsking(open);
        setError(undefined);
        setMessage("");
    }
    function closeDetails(saved: boolean) {
        home();
        if (saved) {
            setMessage("Contact details saved on this device.");
        }
    }
    function acceptImport(next: CareerProfile) {
        setProfile(next);
        setError(undefined);
        setMessage("Selected items saved to your profile.");
    }
    function afterSave(change: CareerChange, updated: CareerProfile) {
        if (change.action === "addExperience" || change.action === "editExperience") {
            const item =
                change.action === "addExperience"
                    ? updated.experiences[0]
                    : updated.experiences.find((entry) => entry.id === change.id);
            if (item && !asking) {
                show(item.kind, item.id);
            }
        } else if (change.action === "deleteExperience") {
            const next = updated.experiences.find((entry) => entry.kind === kind);
            if (next) {
                show(kind, next.id);
            } else {
                home();
            }
        } else if (view !== "library" && !asking) {
            if (change.action === "editFact") {
                setSavedFact(change.id);
            }
            if (change.action === "addFact") {
                setSavedFact(updated.facts.at(-1)?.id);
            }
            setView("facts");
        }
    }

    async function syncProfile(change?: CareerChange) {
        if (busy) {
            return;
        }
        setMessage("");
        setBusy(true);
        setError(undefined);
        try {
            const result =
                change && profile ? await career.update({ revision: profile.revision, change }) : await career.read();
            if (!result.ok) {
                setError(result.reason);
                return;
            }
            setProfile(result.profile);
            if (!change) {
                setAsking(false);
                setView("home");
            } else {
                afterSave(change, result.profile);
            }
        } catch {
            setError("unavailable");
        } finally {
            setBusy(false);
        }
    }
    const loadProfile = useEffectEvent(() => syncProfile());
    useEffect(() => {
        void loadProfile();
    }, [career]);
    useEffect(() => {
        if (!chatProfile || !profile || chatProfile.revision <= profile.revision) {
            return;
        }
        // Keep an open editor pinned to its original revision until its draft is resolved.
        if (asking || importing || view === "editExperience" || typeof view === "object") {
            setError("conflict");
            return;
        }
        setProfile(chatProfile);
        setError(undefined);
    }, [chatProfile, profile, asking, importing, view]);

    const browsing =
        view === "facts" ||
        view === "addExperience" ||
        view === "editExperience" ||
        view === "addFact" ||
        typeof view === "object";
    const editing = browsing && view !== "facts";

    const canGoBack =
        view !== "home" &&
        view !== "details" &&
        (!editing || !profile?.experiences.some((entry) => entry.kind === kind));
    return {
        profile,
        busy,
        error,
        errorMessage: error && errors[error],
        clearError: () => void setError(undefined),
        message,
        clearMessage: () => void setMessage(""),
        heading,
        reload: () => void syncProfile(),
        save: (change: CareerChange) => void syncProfile(change),
        acceptImport,
        closeDetails,
        asking,
        toggleReview,
        navigation: {
            sourceTag,
            view,
            browsing,
            canGoBack,
            selected,
            savedFact,
            kind,
            filter,
            navigate,
            home,
            show,
            preview,
        },
    };
}
export type ProfileNavigation = ReturnType<typeof useProfile>["navigation"];
