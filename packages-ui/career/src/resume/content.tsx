/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Content
 */

import { contacts, entryLabels, type CareerProfile, type Contact } from "@get-hired/career-profile";
import { confirmed } from "@get-hired/career-profile/evidence";
import { type Preferences } from "@get-hired/career-profile";
import {
    classic,
    combinedHeading,
    visibleSections,
    newVersion,
    type ResumeVersion,
} from "@get-hired/career-profile/resume";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { entrySelection } from "./selection.ts";

function SelectionItem({
    id,
    text,
    selected,
    change,
    peers = selected,
}: {
    id: string;
    text: string;
    selected: string[];
    change: (ids: string[]) => void;
    peers?: string[];
}) {
    const [moved, announce] = useState<string[]>();
    const checked = selected.includes(id);
    const order = selected.filter((s) => peers.includes(s));
    function move(delta: number) {
        const copy = [...selected];
        const a = copy.indexOf(id);
        const neighbor = order[order.indexOf(id) + delta];
        if (a < 0 || !neighbor) {
            return;
        }
        const b = copy.indexOf(neighbor);
        [copy[a], copy[b]] = [neighbor, id];
        change(copy);
        announce(copy);
    }
    return (
        <div className="rv-pick">
            <label>
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => void change(checked ? selected.filter((k) => k !== id) : [...selected, id])}
                />
                {text}
            </label>
            {checked && order.length > 1 && (
                <>
                    <small role="status">
                        {moved === selected && "Position " + (order.indexOf(id) + 1) + " of " + order.length}
                    </small>
                    <button
                        type="button"
                        aria-label={"Move up " + text}
                        disabled={order[0] === id}
                        onClick={() => void move(-1)}
                    >
                        <ArrowUp size={14} />
                    </button>
                    <button
                        type="button"
                        aria-label={"Move down " + text}
                        disabled={order.at(-1) === id}
                        onClick={() => void move(1)}
                    >
                        <ArrowDown size={14} />
                    </button>
                </>
            )}
        </div>
    );
}

function ordered<T extends { id: string }>(items: T[], selected: string[]) {
    const rank = (id: string) => (selected.includes(id) ? selected.indexOf(id) : Infinity);
    return [...items].sort((a, b) => rank(a.id) - rank(b.id));
}

export function ResumeContent({
    profile,
    version,
    preferences,
    change,
}: {
    profile: CareerProfile;
    version: ResumeVersion;
    preferences: Preferences;
    change(patch: Partial<ResumeVersion>): void;
}) {
    const design = version.design ?? classic;
    const certificates = ordered(
        profile.experiences.filter((e) => e.kind === "certification"),
        version.entries,
    );
    const facts = profile.facts.filter(confirmed);
    const wording = new Map(version.rewrites?.map((edit) => [edit.id, edit.text]));

    return (
        <>
            <p>
                Only confirmed highlights are available. Use arrows to change their order. Clear content keeps your
                selected contact fields.
            </p>
            <button
                className="cp-link"
                type="button"
                onClick={() => void change({ entries: [], skills: [], highlights: [] })}
            >
                Clear content
            </button>
            <button
                className="cp-link"
                type="button"
                onClick={() => {
                    const initialVersion = newVersion(profile, preferences);
                    change({
                        entries: initialVersion.entries,
                        highlights: initialVersion.highlights,
                        skills: initialVersion.skills,
                        compactSkills: initialVersion.compactSkills,
                    });
                }}
            >
                Restore defaults
            </button>
            {!!version.rewrites?.length && (
                <button className="cp-link" type="button" onClick={() => void change({ rewrites: [] })}>
                    Restore original wording
                </button>
            )}
            <div className="rv-pick">
                <label>
                    <input
                        type="checkbox"
                        checked={!!version.showSummaries}
                        onChange={(e) => void change({ showSummaries: e.target.checked })}
                    />
                    Include summaries
                </label>
            </div>
            <div className="rv-pick">
                <label>
                    <input
                        type="checkbox"
                        checked={!!version.showCourses}
                        onChange={(e) => void change({ showCourses: e.target.checked })}
                    />
                    Include coursework
                </label>
            </div>
            <details>
                <summary>Contact details</summary>
                <small>Only checked fields from My details appear.</small>
                {ordered(
                    (Object.keys(contacts) as Contact[]).map((id) => ({ id })),
                    version.header,
                ).map(({ id }) => (
                    <SelectionItem
                        key={id}
                        id={id}
                        text={contacts[id]}
                        selected={version.header}
                        change={(header) => void change({ header: header as Contact[] })}
                    />
                ))}
            </details>
            {visibleSections(design.order, version.compactSkills).map((kind) => {
                if (kind === "skills") {
                    return (
                        <details key={kind}>
                            <summary>
                                {version.compactSkills ? combinedHeading : "Technical skills"} ·{" "}
                                {version.skills.length +
                                    (version.compactSkills
                                        ? certificates.filter((c) => version.entries.includes(c.id)).length
                                        : 0)}
                            </summary>
                            <div className="rv-pick">
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={!!version.compactSkills}
                                        onChange={(e) => void change({ compactSkills: e.target.checked })}
                                    />
                                    Combine skills and certifications in one section
                                </label>
                            </div>
                            {ordered(profile.tags, version.skills).map((t) => (
                                <SelectionItem
                                    key={t.id}
                                    id={t.id}
                                    text={t.name}
                                    selected={version.skills}
                                    change={(skills) => void change({ skills })}
                                />
                            ))}
                            {version.compactSkills && !!certificates.length && (
                                <>
                                    <strong>Certifications</strong>
                                    {certificates.map((c) => (
                                        <SelectionItem
                                            key={c.id}
                                            id={c.id}
                                            text={[c.title, c.organization].filter(Boolean).join(" · ")}
                                            selected={version.entries}
                                            peers={certificates.map((item) => item.id)}
                                            change={(entries) => void change({ entries })}
                                        />
                                    ))}
                                </>
                            )}
                        </details>
                    );
                }
                const entries = ordered(
                    profile.experiences.filter((e) => e.kind === kind),
                    version.entries,
                );
                return (
                    !!entries.length && (
                        <details key={kind} open={kind === "work"}>
                            <summary>
                                {entryLabels[kind]} · {entries.filter((e) => version.entries.includes(e.id)).length} /{" "}
                                {entries.length}
                            </summary>
                            {entries.map((e) => {
                                const bullets = ordered(
                                    facts.filter((f) => f.experienceId === e.id),
                                    version.highlights,
                                );
                                const enabled = version.entries.includes(e.id);
                                return (
                                    <div key={e.id} className="rv-entry">
                                        <SelectionItem
                                            id={e.id}
                                            text={[e.title, e.organization].filter(Boolean).join(" · ")}
                                            selected={version.entries}
                                            peers={entries.map((x) => x.id)}
                                            change={(selectedEntries) =>
                                                void change(
                                                    entrySelection(
                                                        version,
                                                        selectedEntries,
                                                        e.id,
                                                        bullets.map((f) => f.id),
                                                    ),
                                                )
                                            }
                                        />
                                        {enabled && !!bullets.length && (
                                            <details>
                                                <summary>
                                                    {bullets.filter((f) => version.highlights.includes(f.id)).length}{" "}
                                                    highlights selected
                                                </summary>
                                                {bullets.map((f) => (
                                                    <SelectionItem
                                                        key={f.id}
                                                        text={
                                                            (f.starred ? "★ " : "") +
                                                            (wording.has(f.id)
                                                                ? "Edited · " + wording.get(f.id)
                                                                : f.statement)
                                                        }
                                                        id={f.id}
                                                        selected={version.highlights}
                                                        peers={bullets.map((x) => x.id)}
                                                        change={(highlights) => void change({ highlights })}
                                                    />
                                                ))}
                                            </details>
                                        )}
                                    </div>
                                );
                            })}
                        </details>
                    )
                );
            })}
        </>
    );
}
