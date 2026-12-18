/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Review
 */

import { contacts, entryLabels, type CareerAPI, type CareerProfile } from "@get-hired/career-profile";
import { reviewLimit, reviewRows, reviewSources, sourceLabel, type Review } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import {
    Award,
    BriefcaseBusiness,
    Check,
    ChevronDown,
    ContactRound,
    Files,
    GraduationCap,
    Layers,
    Star,
    Tags,
    Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { labels } from "./editors.tsx";

type Row = ReturnType<typeof reviewRows>[number];

const icons = {
    work: BriefcaseBusiness,
    project: Layers,
    education: GraduationCap,
    certification: Award,
    contact: ContactRound,
    skill: Tags,
};

function groupRows(rows: Row[]) {
    const groups = new Map<string, number[]>();
    rows.forEach((row, i) => {
        const key = row.kind === "experience" ? row.group : row.kind;
        const indices = groups.get(key);
        if (indices) {
            indices.push(i);
        } else {
            groups.set(key, [i]);
        }
    });
    return [...groups.values()];
}

function Suggestion({ row, sources }: { row: Row; sources: boolean }) {
    if (row.kind === "contact") {
        return (
            <>
                <small>
                    {contacts[row.contact.field]}
                    {sources && " · " + sourceLabel(row.file, row.contact.page)}
                </small>
                <strong>{row.contact.value}</strong>
                {row.conflict && <span className="cp-conflict">{row.conflict}</span>}
            </>
        );
    }
    if (row.kind === "skill") {
        return (
            <>
                <small>
                    {row.skill.category ?? labels[row.skill.tag.type]}
                    {sources && " · " + sourceLabel(row.file, row.skill.page)}
                </small>
                <strong>{row.skill.tag.name}</strong>
            </>
        );
    }
    const { bullet, role, file } = row;
    return (
        <>
            <span>{bullet?.statement ?? "Add " + entryLabels[role.fields.kind].toLowerCase() + " record"}</span>
            {!!bullet?.keywords?.length && <small>Search terms · {bullet.keywords.join(", ")}</small>}
            {!!bullet?.tags.length && <small>Tags · {bullet.tags.map((t) => t.name).join(", ")}</small>}
            {sources && (
                <small>
                    {sourceLabel(file, role.page)} · {role.quote}
                    {bullet && bullet.page !== role.page && " · Highlight on p. " + bullet.page}
                </small>
            )}
        </>
    );
}

function ReviewGroup({
    rows,
    indices,
    checked,
    stars,
    toggle,
    star,
    busy,
}: {
    rows: Row[];
    indices: number[];
    checked: Set<number>;
    stars: Set<number>;
    toggle: (index: number) => void;
    star: (index: number) => void;
    busy: boolean;
}) {
    const [sources, showSources] = useState(false);
    const first = indices[0] === undefined ? undefined : rows[indices[0]];
    if (!first) {
        return null;
    }
    const fields = first.kind === "experience" ? first.role.fields : undefined;
    const Icon = icons[first.kind === "experience" ? first.role.fields.kind : first.kind];
    const files = new Set(indices.map((i) => rows[i]!.file)).size;
    const dates =
        fields && [fields.start, fields.end === "present" ? "Present" : fields.end].filter(Boolean).join(" – ");
    const title = fields?.title ?? (first.kind === "contact" ? "My details" : "Tag library");
    return (
        <section
            className="cp-import-group"
            aria-label={title}
        >
            <header className="cp-row">
                <span className="cp-import-icon">
                    <Icon
                        size={18}
                        aria-hidden="true"
                    />
                </span>
                <div>
                    <h2>{title}</h2>
                    {fields && (
                        <small>
                            {[
                                fields.organization ? entryLabels[fields.kind] : "Independent project",
                                fields.organization,
                                dates,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </small>
                    )}
                </div>
                <button
                    type="button"
                    className="cp-link"
                    aria-expanded={sources}
                    onClick={() => void showSources(!sources)}
                >
                    <Files
                        size={14}
                        aria-hidden="true"
                    />
                    {sources ? "Hide sources" : files + (files === 1 ? " source" : " sources")}
                    <ChevronDown
                        size={14}
                        aria-hidden="true"
                    />
                </button>
            </header>
            {first.kind === "experience" && first.conflict && <p className="cp-conflict">{first.conflict}</p>}
            {indices.map((i, n) => {
                const row = rows[i]!;
                const previous = n === 0 ? undefined : rows[indices[n - 1]!];
                const info =
                    row.kind === "experience" && (previous?.kind !== "experience" || previous.role !== row.role)
                        ? row.role.fields
                        : undefined;
                const metadata =
                    info &&
                    [
                        info.location,
                        info.role,
                        info.area,
                        info.score,
                        info.courses?.join(", "),
                        info.url,
                        info.summary,
                        info.keywords?.join(", "),
                    ]
                        .filter(Boolean)
                        .join(" · ");
                return (
                    <div
                        key={i}
                        className="cp-import-item"
                    >
                        {metadata && <small>{metadata}</small>}
                        <div className="cp-row">
                            <label className="cp-proposal">
                                <input
                                    type="checkbox"
                                    checked={checked.has(i)}
                                    disabled={busy || row.duplicate}
                                    onChange={() => void toggle(i)}
                                />
                                <span id={"proposal-" + i}>
                                    <Suggestion
                                        row={row}
                                        sources={sources}
                                    />
                                    {row.duplicate && <small>Already saved or repeated</small>}
                                </span>
                            </label>
                            {row.kind === "experience" && row.bullet && !row.duplicate && (
                                <button
                                    type="button"
                                    className="cp-star"
                                    aria-label="Star bullet"
                                    aria-describedby={"proposal-" + i}
                                    title="Prefer this bullet when relevant in AI drafts"
                                    aria-pressed={stars.has(i)}
                                    disabled={busy}
                                    onClick={() => void star(i)}
                                >
                                    <Star
                                        size={17}
                                        aria-hidden="true"
                                        fill={stars.has(i) ? "currentColor" : "none"}
                                    />
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
        </section>
    );
}

export function ProfileReview({
    review,
    career,
    close,
    finish,
    reload,
    addFolder,
}: {
    addFolder: () => void;
    review: Review;
    career: CareerAPI;
    close: () => void;
    finish: (profile: CareerProfile) => void;
    reload: () => void;
}) {
    const [selected, setSelected] = useState<number[]>([]);
    const [stars, setStars] = useState(new Set<number>());
    const [busy, setBusy] = useState(false);
    const [discard, setDiscard] = useState(false);
    const [error, setError] = useState("");
    const { draft, profile, details } = review;
    const rows = useMemo(() => reviewRows(review), [review]);
    const groups = useMemo(() => groupRows(rows), [rows]);
    const sources = reviewSources(draft);
    const starred = selected.filter((i) => stars.has(i));
    function star(i: number) {
        const next = new Set(stars);
        if (next.has(i)) {
            next.delete(i);
        } else {
            next.add(i);
        }
        setStars(next);
    }
    const skipped = sources.reduce((total, source) => total + source.skipped, 0);
    const checked = new Set(selected);
    function toggle(i: number) {
        const row = rows[i]!;
        if (checked.has(i)) {
            return void setSelected(selected.filter((n) => n !== i));
        }
        const keep = selected.filter((n) => {
            const other = rows[n]!;
            return row.kind !== "contact" || other.kind !== "contact" || row.contact.field !== other.contact.field;
        });
        setSelected([...keep, i]);
    }
    const eligible = rows.flatMap((r, i) => (r.duplicate || r.conflict ? [] : [i]));
    const duplicateCount = rows.filter((r) => r.duplicate).length;
    const conflicts = rows.length - duplicateCount - eligible.length;
    const allNew = eligible.every((i) => checked.has(i));

    async function submit(remove: boolean) {
        setBusy(true);
        setError("");
        try {
            if (remove) {
                if (!(await career.discardImport(draft.id))) {
                    throw new Error();
                }
                close();
                return;
            }
            const result = await career.confirmImport({
                id: draft.id,
                revision: profile.revision,
                details,
                selected,
                starred,
            });
            if (result.ok) {
                finish(result.profile);
            } else {
                setError(
                    result.reason === "conflict"
                        ? "Your profile changed. Reload and check your selections."
                        : "Could not save the selection. Try again.",
                );
            }
        } catch {
            setError("Could not update this review. Try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <article className="cp cp-import cp-review-import">
            <div className="cp-row cp-heading">
                <div>
                    <h1 tabIndex={-1}>Review import</h1>
                    <p>
                        {sources.length === 1 ? draft.file : sources.length + " documents"} · {eligible.length} new
                        {conflicts > 0 && " · " + conflicts + " need review"}
                        {duplicateCount > 0 && " · " + duplicateCount + " already saved or repeated"}
                    </p>
                </div>
                <div className="cp-row cp-tools">
                    {sources.length < reviewLimit && (
                        <SudoButton
                            type="button"
                            variant="outline"
                            isDisabled={busy || !!selected.length || !!stars.size || discard}
                            onClick={addFolder}
                        >
                            Add folder
                        </SudoButton>
                    )}
                    <SudoButton
                        type="button"
                        variant="outline"
                        isDisabled={busy}
                        onClick={close}
                    >
                        Review later
                    </SudoButton>
                </div>
            </div>
            <p>
                Selected bullets will be confirmed with their experience and tags. Unselected items will be discarded.
            </p>
            {!!skipped && (
                <p className="cp-conflict">
                    {skipped} items skipped because their source or format could not be verified.
                </p>
            )}
            {!!draft.omitted?.length && (
                <details>
                    <summary>Files without suggestions ({draft.omitted.length})</summary>
                    {draft.omitted.map((file, i) => (
                        <p key={i}>{file}</p>
                    ))}
                </details>
            )}
            <div className="cp-panel cp-review-list">
                {groups.map((indices) => (
                    <ReviewGroup
                        key={indices[0]}
                        rows={rows}
                        indices={indices}
                        checked={checked}
                        stars={stars}
                        toggle={toggle}
                        star={star}
                        busy={busy}
                    />
                ))}
            </div>
            <div className="cp-row cp-review-note">
                <small>
                    <Star
                        size={14}
                        aria-hidden="true"
                    />{" "}
                    AI favors starred bullets when relevant. Only selected bullets keep their stars.
                </small>
                <SudoButton
                    type="button"
                    variant="ghost"
                    size="small"
                    isDisabled={busy || discard}
                    onClick={() => void setDiscard(true)}
                >
                    <Trash2 size={15} />
                    Discard review
                </SudoButton>
            </div>
            <div className="cp-review-footer">
                {error && (
                    <div
                        role="alert"
                        className="cp-alert"
                    >
                        {error}
                        <button
                            type="button"
                            onClick={reload}
                        >
                            Reload review
                        </button>
                    </div>
                )}
                {discard ? (
                    <div className="cp-delete">
                        <p>Discard all suggestions in this review? Your saved profile stays unchanged.</p>
                        <SudoButton
                            type="button"
                            variant="ghost"
                            isDisabled={busy}
                            onClick={() => void setDiscard(false)}
                        >
                            Keep reviewing
                        </SudoButton>
                        <SudoButton
                            type="button"
                            variant="destructive"
                            isDisabled={busy}
                            onClick={() => void submit(true)}
                        >
                            Discard suggestions
                        </SudoButton>
                    </div>
                ) : (
                    <div className="cp-row cp-review-actions">
                        <div role="status">
                            <strong>
                                {selected.length} of {rows.length - duplicateCount} selected
                            </strong>
                            <small>{starred.length} starred for AI drafts</small>
                        </div>
                        <button
                            type="button"
                            className="cp-link"
                            disabled={busy || allNew}
                            onClick={() => void setSelected([...selected, ...eligible.filter((i) => !checked.has(i))])}
                        >
                            Select all new
                        </button>
                        {!!selected.length && (
                            <button
                                type="button"
                                className="cp-link"
                                disabled={busy}
                                onClick={() => void setSelected([])}
                            >
                                Clear selection
                            </button>
                        )}
                        <SudoButton
                            type="button"
                            isDisabled={busy || !selected.length}
                            onClick={() => void submit(false)}
                        >
                            <Check size={16} />
                            Confirm &amp; import ({selected.length})
                        </SudoButton>
                    </div>
                )}
            </div>
        </article>
    );
}
