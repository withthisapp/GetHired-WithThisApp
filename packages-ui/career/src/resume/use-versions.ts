/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Use Versions
 */

import type { CareerProfile } from "@get-hired/career-profile";
import { type Preferences } from "@get-hired/career-profile";
import {
    classic,
    newVersion,
    refreshVersion,
    type ResumeVersion,
    type ResumeAPI,
} from "@get-hired/career-profile/resume";
import { useEffect, useState } from "react";
import { editVersion } from "./selection.ts";

interface VersionOptions {
    career: Pick<ResumeAPI, "versions" | "saveVersion" | "deleteResume">;
    preferences: Preferences;
    profile: CareerProfile;
    initial?: ResumeVersion | undefined;
    close(): void;
    savePreferences(next: Preferences): Promise<boolean>;
}

export function useVersions({ career, preferences, profile, initial, close, savePreferences }: VersionOptions) {
    const [defaults, setDefaults] = useState(preferences);
    const [lastDraft, setLastDraft] = useState(initial);
    const [versions, setVersions] = useState<ResumeVersion[]>([]);
    const [draft, setDraft] = useState(() =>
        initial ? refreshVersion(initial, profile) : newVersion(profile, preferences),
    );
    // The picker follows the loaded content. Writes still compare against the saved head.
    const [restoredFrom, setRestoredFrom] = useState<number>();
    const [notice, notify] = useState(
        initial ? "Changes to resume content require a new letter. Earlier drafts stay available." : "",
    );
    const [dirty, mark] = useState(false);
    const [busy, lock] = useState(false);
    const [confirm, ask] = useState<"delete" | "close" | ResumeVersion>();
    useEffect(() => {
        void career
            .versions()
            .then(setVersions)
            .catch(() => void notify("Could not load saved versions."));
    }, [career]);
    function change(patch: Partial<ResumeVersion>) {
        setDraft(editVersion(draft, patch));
        notify("");
        mark(true);
        ask(undefined);
    }
    function load(next: ResumeVersion) {
        const current = refreshVersion(next, profile);
        const latest = versions.find((v) => v.id === next.id);
        if (latest && latest.version > next.version) {
            setDraft({ ...current, version: latest.version });
            setRestoredFrom(next.version);
            mark(true);
            notify("");
            ask(undefined);
            return;
        }
        setDraft(current);
        setRestoredFrom(undefined);
        const tailored = next.id === initial?.id;
        mark(false);
        const getVersionStatus = () => {
            if (next.revision !== profile.revision) {
                return "Profile changed. Review the current selection before saving or exporting.";
            }
            if (tailored) {
                return "Changes to resume content require a new letter. Earlier drafts stay available.";
            }
            return "";
        };
        notify(getVersionStatus());
        ask(undefined);
    }
    if (defaults !== preferences) {
        setDefaults(preferences);
        if (!dirty && !draft.version) {
            setDraft(newVersion(profile, preferences));
        }
    }
    if (draft.revision !== profile.revision) {
        setDraft(!dirty && !draft.version ? newVersion(profile, preferences) : refreshVersion(draft, profile));
        notify("Profile changed. Review the current selection before saving or exporting.");
        ask(undefined);
    }
    // Job analysis can open a second draft while this editor is still mounted.
    if (initial && initial !== lastDraft) {
        setLastDraft(initial);
        if (dirty) {
            ask(initial);
        } else {
            load(initial);
        }
    }
    async function save(copy: boolean) {
        lock(true);
        try {
            const saved = await career.saveVersion(
                copy
                    ? { ...draft, id: crypto.randomUUID(), name: draft.name.slice(0, 112) + " (copy)", version: 0 }
                    : draft,
            );
            if (!saved) {
                throw new Error();
            }
            setVersions([saved, ...versions]);
            load(saved);
            notify(saved.id === initial?.id ? "Application resume updated." : "Saved on this device.");
        } catch {
            notify("Could not save. Reopen Resumes to check for changes.");
        } finally {
            lock(false);
        }
    }
    async function proceed() {
        if (confirm === "close") {
            return void close();
        }
        if (confirm !== "delete") {
            if (confirm) {
                load(confirm);
            }
            return;
        }
        lock(true);
        try {
            const result = await career.deleteResume(draft.id, draft.version);
            if (result === "linked") {
                notify("A job still uses this resume. You can save an independent copy.");
            } else if (result === "stale") {
                notify("This resume changed or was removed. Save a copy to keep your edits, then reopen Resumes.");
            } else {
                setVersions(versions.filter((item) => item.id !== draft.id));
                load(newVersion(profile, preferences));
                notify("Resume deleted.");
            }
        } catch {
            notify("Could not confirm deletion. Check saved versions before trying again.");
        } finally {
            lock(false);
            ask(undefined);
        }
    }

    function selectVersion(id: string) {
        const next = versions.find((item) => item.id + ":" + item.version === id) ?? newVersion(profile, preferences);
        if (dirty) {
            ask(next);
        } else {
            load(next);
        }
    }
    async function saveDesign() {
        lock(true);
        const { template, paper } = draft.design ?? classic;
        const saved = await savePreferences({ ...preferences, design: { template, paper } }).catch(() => false);
        notify(saved ? "Default template and paper saved." : "Could not save design defaults.");
        lock(false);
    }
    return {
        draft,
        restoredFrom,
        versions,
        notice,
        dirty,
        busy,
        confirm,
        ask,
        save,
        proceed,
        selectVersion,
        saveDesign,
        change,
        close,
    };
}

export type VersionEditor = ReturnType<typeof useVersions>;
