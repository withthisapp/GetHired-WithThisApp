/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Experience Browser
 */

import { entryLabels, hasHighlights, type CareerChange, type CareerProfile } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowRight, Pencil, Plus } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { ExperienceEditor, FactEditor } from "../editors.tsx";
import { Highlights, Role } from "../highlights.tsx";
import type { ProfileNavigation } from "./use-profile.ts";

export function ExperienceBrowser({
    profile,
    navigation,
    busy,
    save,
}: {
    profile: CareerProfile;
    navigation: Pick<ProfileNavigation, "view" | "kind" | "selected" | "savedFact" | "navigate" | "home" | "show">;
    busy: boolean;
    save(change: CareerChange): void;
}) {
    const { view, kind, selected, savedFact, navigate, home, show } = navigation;
    const detail = useRef<HTMLElement>(null);
    const list = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (detail.current) {
            detail.current.scrollTop = 0;
        }
        if (view !== "facts") {
            return;
        }
        if (savedFact) {
            detail.current?.querySelector('[data-fact="' + savedFact + '"]')?.scrollIntoView({ block: "nearest" });
        }
        list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
        if (detail.current && detail.current.getBoundingClientRect().top > window.innerHeight - 130) {
            detail.current.scrollIntoView({ block: "start" });
        }
    }, [view, selected, kind, savedFact]);
    const entries = profile.experiences.filter((e) => e.kind === kind);
    const item = entries.find((e) => e.id === selected) ?? entries[0];
    const facts = profile.facts.filter((f) => f.experienceId === item?.id);
    const editing = view !== "facts";
    const controls = { save, busy, cancel: () => (item ? void show(kind, item.id) : void home()) };
    const related = profile.experiences.find((e) => e.id === item?.workId);

    function renderDetail() {
        if (view === "addExperience" || view === "editExperience") {
            return (
                <ExperienceEditor
                    entries={profile.experiences}
                    initialKind={kind}
                    hasBullets={view === "editExperience" && facts.length > 0}
                    {...controls}
                    item={view === "editExperience" ? item : undefined}
                />
            );
        }
        if (!item) {
            return null;
        }
        if (view === "addFact" || typeof view === "object") {
            return (
                <FactEditor
                    {...controls}
                    library={profile.tags}
                    owner={item}
                    item={typeof view === "object" ? view : undefined}
                />
            );
        }
        return (
            <>
                <div className="cp-row cp-title">
                    <Role item={item} />
                    <SudoButton
                        type="button"
                        variant="ghost"
                        size="small"
                        isDisabled={busy}
                        onClick={() => void navigate("editExperience")}
                    >
                        <Pencil size={14} />
                        Edit {kind === "work" ? "job" : entryLabels[kind].toLowerCase()}
                    </SudoButton>
                </div>
                {related && (
                    <button
                        type="button"
                        className="cp-link cp-related"
                        onClick={() => void show("work", related.id)}
                    >
                        Related work · {related.title} · {related.organization}
                        <ArrowRight size={14} />
                    </button>
                )}
                {hasHighlights(item) && (
                    <Highlights
                        key={item.id}
                        {...controls}
                        library={profile.tags}
                        facts={facts}
                        edit={(fact) => void navigate(fact ?? "addFact")}
                    />
                )}
            </>
        );
    }
    return (
        <div className={item ? "cp-grid" : "cp-grid cp-create"}>
            {item && (
                <div
                    className="cp-list"
                    ref={list}
                >
                    <div className="cp-row">
                        <h2>
                            {entries.length} {entries.length === 1 ? "entry" : "entries"}
                        </h2>
                        <button
                            type="button"
                            className="cp-link"
                            disabled={busy || editing}
                            onClick={() => void navigate("addExperience")}
                        >
                            <Plus size={15} />
                            Add {kind === "work" ? "job" : entryLabels[kind].toLowerCase()}
                        </button>
                    </div>
                    {entries.map((entry) => (
                        <button
                            type="button"
                            key={entry.id}
                            className="cp-choice"
                            aria-current={entry.id === item.id && view !== "addExperience" ? "true" : undefined}
                            disabled={busy || editing}
                            onClick={() => void show(entry.kind, entry.id)}
                        >
                            <span>
                                <strong>{entry.title}</strong>
                                {entry.organization ?? "Independent project"}
                                <small>
                                    {[entry.start, entry.end === "present" ? "Present" : entry.end]
                                        .filter(Boolean)
                                        .join(" – ")}
                                </small>
                            </span>
                        </button>
                    ))}
                </div>
            )}
            <section
                ref={detail}
                className="cp-panel cp-detail"
                aria-label="Entry details"
            >
                {renderDetail()}
            </section>
        </div>
    );
}
