/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Highlights
 */

import {
    entryLabels,
    type CareerFact,
    type CareerProfile,
    type CareerTag,
    type Experience,
} from "@get-hired/career-profile";
import { confirmedTags, resumeEvidence } from "@get-hired/career-profile/evidence";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { Check, Pencil, Plus, Star } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { labels, sources, type Controls } from "./editors.tsx";
import { tagTypes } from "@get-hired/career-tags";
import { BulletTags } from "./tags.tsx";

const states = { unconfirmed: "Needs review", confirmed: "Confirmed", disputed: "Disputed", rejected: "Rejected" };

export function Role({ item }: { item: Experience }) {
    const end = item.end === "present" ? "Present" : item.end;
    let period;
    if (item.start && end) {
        period = item.start + " – " + end;
    } else if (item.start) {
        period = "Started " + item.start;
    } else if (end === "Present") {
        period = "Current";
    } else {
        period = end && "Ended " + end;
    }
    return (
        <div>
            <h2>{item.title}</h2>
            <p>
                {[entryLabels[item.kind], item.organization, item.location, item.role, item.area, item.score, period]
                    .filter(Boolean)
                    .join(" · ")}
            </p>
            {item.summary && <p>{item.summary}</p>}
            <small>{[item.url, item.keywords?.join(", "), item.courses?.join(", ")].filter(Boolean).join(" · ")}</small>
        </div>
    );
}

export function Preview({
    profile,
    show,
    filter,
}: {
    profile: CareerProfile;
    filter: string;
    show: (id: string, tag: string) => void;
}) {
    const [tagId, setTagId] = useState(filter);
    const options = confirmedTags(profile);
    const missing = !!tagId && !options.some((item) => item.id === tagId);
    const { experiences } = resumeEvidence(
        profile,
        options.find((t) => t.id === tagId),
    );
    return (
        <section className="cp-panel cp-paper">
            <div className="cp-row cp-filter">
                <h2>Work and projects</h2>
                {options.length > 0 && (
                    <label>
                        Filter by tag
                        <SudoNativeSelect value={tagId} onChange={(e) => void setTagId(e.currentTarget.value)}>
                            <option value="">All bullets</option>
                            {tagTypes.map(
                                (type) =>
                                    options.some((t) => t.type === type) && (
                                        <optgroup key={type} label={labels[type]}>
                                            {options
                                                .filter((t) => t.type === type)
                                                .map((t) => (
                                                    <option key={t.id} value={t.id}>
                                                        {t.name}
                                                        {t.aliases.length ? " · " + t.aliases.join(", ") : ""}
                                                    </option>
                                                ))}
                                        </optgroup>
                                    ),
                            )}
                        </SudoNativeSelect>
                    </label>
                )}
            </div>
            {missing && (
                <p role="status">
                    No confirmed highlights remain for this tag.{" "}
                    <button className="cp-link" type="button" onClick={() => void setTagId("")}>
                        Clear filter
                    </button>
                </p>
            )}
            {!missing && !experiences.length && <p>Confirm a bullet in your profile to include it here.</p>}
            {!missing &&
                experiences.map((item) => (
                    <article key={item.id}>
                        <div className="cp-row">
                            <Role item={item} />
                            <SudoButton
                                type="button"
                                variant="ghost"
                                size="small"
                                onClick={() => void show(item.id, tagId)}
                            >
                                Review sources
                            </SudoButton>
                        </div>
                        <ul>
                            {item.facts.map((f) => (
                                <li key={f.id}>{f.statement}</li>
                            ))}
                        </ul>
                    </article>
                ))}
        </section>
    );
}

function Highlight({
    fact,
    library,
    edit,
    save,
    busy,
}: Controls & { fact: CareerFact; library: CareerTag[]; edit: () => void }) {
    return (
        <li className="cp-fact" data-fact={fact.id}>
            <div className="cp-row cp-point">
                <p id={"point-" + fact.id} className="cp-statement">
                    {fact.statement}
                </p>
                <button
                    type="button"
                    className="cp-star"
                    aria-pressed={!!fact.starred}
                    aria-label="Star bullet"
                    aria-describedby={"point-" + fact.id}
                    title="Prefer this bullet when relevant in AI drafts"
                    aria-disabled={busy}
                    onClick={() => !busy && void save({ action: "starFact", id: fact.id, starred: !fact.starred })}
                >
                    <Star size={17} aria-hidden="true" fill={fact.starred ? "currentColor" : "none"} />
                </button>
            </div>
            <BulletTags save={save} busy={busy} library={library} fact={fact} />
            {!!fact.keywords?.length && <small className="cp-keywords">{fact.keywords.join(" · ")}</small>}
            <div className="cp-row cp-fact-actions">
                <details open={fact.status === "unconfirmed" || fact.status === "disputed"}>
                    <summary data-status={fact.status}>{states[fact.status]} · Source & review</summary>
                    <p>
                        {sources[fact.source.type]}
                        {fact.source.reference && " · " + fact.source.reference}
                    </p>
                    <div className="cp-row cp-review">
                        <div data-status={fact.status}>
                            <SudoNativeSelect
                                aria-label="Review status"
                                value={fact.status}
                                disabled={busy}
                                onChange={(e) =>
                                    void save({
                                        action: "reviewFact",
                                        id: fact.id,
                                        status: e.currentTarget.value as CareerFact["status"],
                                    })
                                }
                            >
                                {Object.entries(states).map(([key, name]) => (
                                    <option value={key} key={key}>
                                        {name}
                                    </option>
                                ))}
                            </SudoNativeSelect>
                        </div>
                        {fact.confirmedAt && <span>Confirmed {new Date(fact.confirmedAt).toLocaleDateString()}</span>}
                        {fact.status === "unconfirmed" && (
                            <SudoButton
                                type="button"
                                variant="outline"
                                size="small"
                                isDisabled={busy}
                                onClick={() => void save({ action: "reviewFact", id: fact.id, status: "confirmed" })}
                            >
                                <Check size={15} />
                                Confirm bullet
                            </SudoButton>
                        )}
                    </div>
                </details>
                <button type="button" className="cp-link" disabled={busy} onClick={edit}>
                    <Pencil size={14} />
                    Edit bullet
                </button>
            </div>
        </li>
    );
}

export function Highlights({
    tag,
    facts,
    library,
    edit,
    ...controls
}: Controls & {
    tag?: string | undefined;
    facts: CareerFact[];
    library: CareerTag[];
    edit: (fact?: CareerFact) => void;
}) {
    const [group, choose] = useState<"All" | "Needs review">("All");
    const [query, search] = useState("");
    const [skill, filter] = useState(tag ? "tag:" + tag : "");
    const list = useRef<HTMLUListElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);
    const position = useRef<number | undefined>(undefined);
    useLayoutEffect(() => {
        if (!controls.busy && position.current !== undefined) {
            const rows = list.current?.querySelectorAll<HTMLButtonElement>(".cp-star");
            const next = rows?.[Math.min(position.current, rows.length - 1)];
            (next ?? searchBox.current)?.focus();
            position.current = undefined;
        }
    }, [facts, controls.busy]);
    const tags = library.filter((t) =>
        facts.some((f) => f.tags.some((l) => l.tagId === t.id && l.status === "accepted")),
    );
    const terms = [
        ...tags.map((t) => ({ id: "tag:" + t.id, text: t.name + " · " + labels[t.type] })),
        ...Array.from(new Set(facts.flatMap((f) => f.keywords ?? [])), (name) => ({
            id: "keyword:" + name,
            text: name + " · Keyword",
        })),
    ].sort((left, right) => left.text.localeCompare(right.text));
    const missing = !!skill && !terms.some((term) => term.id === skill);
    const matches = facts.filter((f) => {
        const linked = tags.filter((t) => f.tags.some((l) => l.tagId === t.id && l.status === "accepted"));
        const keywords = [...(f.keywords ?? []), ...linked.map((t) => t.name)];
        return (
            (!skill ||
                linked.some((t) => "tag:" + t.id === skill) ||
                f.keywords?.some((k) => "keyword:" + k === skill)) &&
            [f.statement, ...keywords, ...linked.flatMap((t) => t.aliases)].some((s) =>
                s.toLowerCase().includes(query.trim().toLowerCase()),
            )
        );
    });
    const groups = {
        All: matches,
        "Needs review": matches.filter((f) => f.status === "unconfirmed" || f.status === "disputed"),
    };
    const shown = groups[group];
    return (
        <>
            <div className="cp-row cp-count">
                <div>
                    <h2>Highlights</h2>
                    <span role="status">
                        {facts.filter((f) => f.status === "confirmed").length} of {facts.length} confirmed
                        {group === "Needs review" && " · " + shown.length + " left in this view"}
                    </span>
                </div>
                <SudoButton type="button" isDisabled={controls.busy} onClick={() => void edit()}>
                    <Plus size={16} />
                    Add bullet
                </SudoButton>
            </div>
            {!facts.length ? (
                <p>Describe a contribution or result, then confirm it to use it in resumes.</p>
            ) : (
                <>
                    <div className="cp-filters" role="group" aria-label="Highlight review status">
                        {(Object.keys(groups) as (keyof typeof groups)[]).map((g) => (
                            <button key={g} type="button" aria-pressed={group === g} onClick={() => void choose(g)}>
                                {g} <span>{groups[g].length}</span>
                            </button>
                        ))}
                    </div>
                    <div className="cp-row cp-search">
                        <input
                            type="search"
                            ref={searchBox}
                            aria-label="Search highlights"
                            value={query}
                            placeholder="Search highlights"
                            onChange={(e) => void search(e.target.value)}
                        />
                        {!!terms.length && (
                            <SudoNativeSelect
                                value={skill}
                                aria-label="Filter by skill"
                                onChange={(e) => void filter(e.currentTarget.value)}
                            >
                                <option value="">All skills & keywords</option>
                                {missing && <option value={skill}>Unavailable filter</option>}
                                {terms.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.text}
                                    </option>
                                ))}
                            </SudoNativeSelect>
                        )}
                    </div>
                    {!shown.length && <p role="status">No matching highlights in this group.</p>}
                    {!shown.length && (skill || query) && (
                        <button
                            type="button"
                            className="cp-link"
                            onClick={() => {
                                filter("");
                                search("");
                            }}
                        >
                            Clear filter
                        </button>
                    )}
                    <ul className="cp-bullets" ref={list}>
                        {shown.map((f, index) => (
                            <Highlight
                                {...controls}
                                save={(change) => {
                                    if (change.action === "reviewFact" && group === "Needs review") {
                                        position.current = index;
                                    }
                                    controls.save(change);
                                }}
                                key={f.id}
                                fact={f}
                                library={library}
                                edit={() => void edit(f)}
                            />
                        ))}
                    </ul>
                </>
            )}
        </>
    );
}
