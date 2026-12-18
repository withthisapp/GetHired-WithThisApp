/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Tags
 */

import { formText } from "./form-text.ts";
import type { CareerFact, CareerTag } from "@get-hired/career-profile";
import { nameLimit, names, splitTags, tagLimit, tagTypes, type TagType } from "@get-hired/career-tags";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { Pencil, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Actions, labels, type Controls } from "./editors.tsx";

export const kinds = ["unclassified", ...tagTypes] as const;

export function BulletTags({ fact, library, save, busy }: Controls & { fact: CareerFact; library: CareerTag[] }) {
    const tags = (status: "accepted" | "suggested") =>
        library.filter((tag) => fact.tags.some((link) => link.tagId === tag.id && link.status === status));
    const accepted = tags("accepted");
    return (
        <>
            {!!accepted.length && (
                <ul
                    className="cp-tags"
                    aria-label="Tags"
                >
                    {kinds.map((type) => {
                        const group = accepted.filter((tag) => tag.type === type);
                        return (
                            group.length > 0 && (
                                <li
                                    data-kind={type}
                                    key={type}
                                >
                                    <span>{labels[type]}</span>
                                    {group.map((t) => t.name).join(", ")}
                                </li>
                            )
                        );
                    })}
                </ul>
            )}
            {tags("suggested").map((t) => (
                <div
                    key={t.id}
                    className="cp-row cp-suggestion"
                >
                    <span>
                        Suggested {labels[t.type].toLowerCase()} · {t.name}
                    </span>
                    {(["accepted", "rejected"] as const).map((status) => (
                        <SudoButton
                            key={status}
                            type="button"
                            variant="outline"
                            size="small"
                            isDisabled={busy}
                            onClick={() => void save({ action: "reviewTag", id: fact.id, tagId: t.id, status })}
                        >
                            {status === "accepted" ? "Accept" : "Reject"}
                        </SudoButton>
                    ))}
                </div>
            ))}
        </>
    );
}

export function TagLibrary({
    library,
    facts,
    preview,
    ...controls
}: Controls & {
    library: CareerTag[];
    facts: CareerFact[];
    preview: (id: string) => void;
}) {
    const [item, setItem] = useState<CareerTag | "new">();
    const [query, search] = useState("");
    const form = useRef<HTMLFormElement>(null);
    useEffect(() => {
        if (item) {
            form.current?.querySelector("input")?.focus();
        }
    }, [item]);
    const tag = item === "new" ? undefined : item;
    if (item) {
        return (
            <form
                ref={form}
                className="cp-panel cp-editor cp-library"
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const category = formText(data.get("category")).trim();
                    const fields = {
                        name: formText(data.get("name")),
                        type: data.get("type") as TagType,
                        aliases: names(formText(data.get("aliases"))),
                        description: formText(data.get("description")),
                        ...(category && { category }),
                    };
                    controls.save(tag ? { action: "editTag", id: tag.id, fields } : { action: "addTag", fields });
                }}
            >
                <div>
                    <h2>{tag ? "Edit shared tag" : "Add skill"}</h2>
                    <p>Changes apply to every bullet that uses this tag. Bullet text and reviews stay unchanged.</p>
                </div>
                <div className="cp-fields">
                    <label>
                        Name
                        <input
                            required
                            name="name"
                            maxLength={nameLimit}
                            defaultValue={tag?.name}
                            onChange={(e) =>
                                void e.target.setCustomValidity(
                                    !e.target.value.trim() || splitTags(e.target.value).length !== 1
                                        ? "Enter one tag name."
                                        : "",
                                )
                            }
                        />
                    </label>
                    <label>
                        Type
                        <SudoNativeSelect
                            name="type"
                            required
                            defaultValue={tag?.type === "unclassified" ? "" : (tag?.type ?? "skill")}
                        >
                            <option
                                value=""
                                disabled
                            >
                                Choose a type
                            </option>
                            {tagTypes.map((type) => (
                                <option
                                    key={type}
                                    value={type}
                                >
                                    {labels[type]}
                                </option>
                            ))}
                        </SudoNativeSelect>
                    </label>
                </div>
                <label>
                    Resume group (optional)
                    <input
                        name="category"
                        maxLength={150}
                        list="cp-groups"
                        defaultValue={tag?.category}
                    />
                    <datalist id="cp-groups">
                        {Array.from(new Set(library.map((t) => t.category).filter(Boolean))).map((g) => (
                            <option
                                key={g}
                                value={g}
                            />
                        ))}
                    </datalist>
                </label>
                <label>
                    Aliases (optional)
                    <input
                        name="aliases"
                        placeholder="Other names, separated by commas"
                        defaultValue={tag?.aliases.join(", ")}
                        onChange={(e) => {
                            const values = names(e.target.value);
                            e.target.setCustomValidity(
                                values.length > tagLimit || values.some((v) => v.length > nameLimit)
                                    ? `Use up to ${tagLimit} aliases of up to ${nameLimit} characters each.`
                                    : "",
                            );
                        }}
                    />
                </label>
                <label>
                    Description (optional)
                    <textarea
                        name="description"
                        rows={2}
                        maxLength={500}
                        defaultValue={tag?.description}
                    />
                </label>
                <Actions
                    {...controls}
                    cancel={() => {
                        setItem(undefined);
                        controls.cancel?.();
                    }}
                    label="Save tag"
                    remove={tag && { action: "deleteTag", id: tag.id }}
                />
            </form>
        );
    }

    const matches = library.filter((t) =>
        [t.name, ...t.aliases, t.category, labels[t.type]].some((value) =>
            value?.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    );
    const groups = new Map<string, CareerTag[]>();
    for (const option of matches) {
        const group = option.category || labels[option.type];
        if (!groups.has(group)) {
            groups.set(group, []);
        }
        groups.get(group)!.push(option);
    }
    return (
        <section className="cp-panel cp-library">
            <div className="cp-row cp-search">
                <input
                    type="search"
                    aria-label="Search skills"
                    placeholder="Search skills, groups or aliases"
                    value={query}
                    onChange={(e) => void search(e.target.value)}
                />
                <SudoButton
                    type="button"
                    onClick={() => void setItem("new")}
                >
                    <Plus size={15} />
                    Add skill
                </SudoButton>
            </div>
            {!matches.length && (
                <p>{library.length ? "No matching skills." : "Add a skill or import a resume to get started."}</p>
            )}
            {Array.from(groups, ([name, group]) => {
                group.sort((a, b) => a.name.localeCompare(b.name));
                return (
                    <section
                        key={name}
                        data-kind={group[0]!.type}
                    >
                        <h2>
                            {name} · {group.length}
                        </h2>
                        {group.map((t) => {
                            const count = facts.filter(
                                (f) =>
                                    f.status === "confirmed" &&
                                    f.tags.some((l) => l.tagId === t.id && l.status === "accepted"),
                            ).length;
                            return (
                                <div
                                    className="cp-row"
                                    key={t.id}
                                >
                                    <div>
                                        <strong>{t.name}</strong>
                                        {t.category && <small> · {labels[t.type]}</small>}
                                        {t.aliases.length > 0 && <small> · {t.aliases.join(", ")}</small>}
                                        {t.description && <p>{t.description}</p>}
                                    </div>
                                    {count > 0 && (
                                        <button
                                            type="button"
                                            className="cp-link"
                                            onClick={() => void preview(t.id)}
                                        >
                                            {count} confirmed
                                        </button>
                                    )}
                                    <button
                                        className="cp-link"
                                        type="button"
                                        aria-label={"Edit " + t.name + " (" + labels[t.type] + ")"}
                                        onClick={() => void setItem(t)}
                                    >
                                        <Pencil size={14} />
                                        Edit
                                    </button>
                                </div>
                            );
                        })}
                    </section>
                );
            })}
        </section>
    );
}
