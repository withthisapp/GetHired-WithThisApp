/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Tags
 */

import type { CareerFact, CareerTag } from "@get-hired/career-profile";
import { nameLimit, names, separator, tagLimit, tagTypes, type TagType } from "@get-hired/career-tags";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { Actions, labels, type Controls } from "./editors.tsx";

export const kinds = ["unclassified", ...tagTypes] as const;

export function BulletTags({ fact, library, save, busy }: Controls & { fact: CareerFact; library: CareerTag[] }) {
    const tags = (status: "accepted" | "suggested") => library.filter(tag =>
        fact.tags.some(link => link.tagId === tag.id && link.status === status));
    const accepted = tags("accepted");
    return <>
        {!!accepted.length && <ul className="cp-tags" aria-label="Tags">
            {kinds.map(type => {
                const group = accepted.filter(tag => tag.type === type);
                return group.length > 0 && <li data-kind={type} key={type}>
                    <span>{labels[type]}</span>{group.map(t => t.name).join(", ")}
                </li>;
            })}
        </ul>}
        {tags("suggested").map(t => <div key={t.id} className="cp-row cp-suggestion">
            <span>Suggested {labels[t.type].toLowerCase()} · {t.name}</span>
            {(["accepted", "rejected"] as const).map(status =>
                <SudoButton key={status} type="button" variant="outline" size="small" isDisabled={busy}
                    onClick={() => save({ action: "reviewTag", id: fact.id, tagId: t.id, status })}>
                    {status === "accepted" ? "Accept" : "Reject"}
                </SudoButton>)}
        </div>)}
    </>;
}

export function TagLibrary({ library, ...controls }: Controls & { library: CareerTag[] }) {
    const [item, setItem] = useState<CareerTag>();
    if (item) return <form className="cp-panel cp-editor cp-library" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        controls.save({ action: "editTag", id: item.id, fields: {
            name: String(data.get("name")), type: data.get("type") as TagType,
            aliases: names(String(data.get("aliases"))), description: String(data.get("description")),
        } });
    }}>
        <div>
            <h2>Edit shared tag</h2>
            <p>Changes apply to every bullet that uses this tag. Bullet text and reviews stay unchanged.</p>
        </div>
        <div className="cp-fields">
            <label>Name
                <input required name="name" maxLength={nameLimit} defaultValue={item.name}
                    onChange={e => e.target.setCustomValidity(!e.target.value.trim() || separator.test(e.target.value)
                        ? "Enter one tag name." : "")}/>
            </label>
            <label>Type
                <SudoNativeSelect name="type" required defaultValue={item.type === "unclassified" ? "" : item.type}>
                    <option value="" disabled>Choose a type</option>
                    {tagTypes.map(type => <option key={type} value={type}>{labels[type]}</option>)}
                </SudoNativeSelect>
            </label>
        </div>
        <label>Aliases (optional)
            <input name="aliases" placeholder="Other names, separated by commas" defaultValue={item.aliases.join(", ")}
                onChange={e => {
                    const values = names(e.target.value);
                    e.target.setCustomValidity(values.length > tagLimit || values.some(v => v.length > nameLimit)
                        ? `Use up to ${tagLimit} aliases of up to ${nameLimit} characters each.` : "");
                }}/>
        </label>
        <label>Description (optional)
            <textarea name="description" rows={2} maxLength={500} defaultValue={item.description}/>
        </label>
        <Actions {...controls} cancel={() => { setItem(undefined); controls.cancel?.(); }} label="Save tag"
            remove={{ action: "deleteTag", id: item.id }}/>
    </form>;

    return <section className="cp-panel cp-library">
        {kinds.map(type => {
            const group = library.filter(t => t.type === type).sort((a, b) => a.name.localeCompare(b.name));
            return group.length > 0 && <section key={type} data-kind={type}>
                <h2>{labels[type]}</h2>
                {type === "unclassified" && <p>Choose a type for these tags imported from earlier profiles.</p>}
                {group.map(t => <div className="cp-row" key={t.id}>
                    <div>
                        <strong>{t.name}</strong>
                        {t.aliases.length > 0 && <small> · {t.aliases.join(", ")}</small>}
                        {t.description && <p>{t.description}</p>}
                    </div>
                    <button className="cp-link" type="button" aria-label={"Edit " + t.name + " (" + labels[t.type] + ")"}
                        onClick={() => setItem(t)}><Pencil size={14}/>Edit</button>
                </div>)}
            </section>;
        })}
    </section>;
}
