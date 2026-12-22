/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Shortcuts
 * @description Sites
 */

import type { BrowserAPI } from "@get-hired/browser-core";
import {
    ArrowDown,
    ArrowUp,
    ArrowUpRight,
    BriefcaseBusiness,
    Building2,
    Check,
    Globe2,
    ListOrdered,
    Pencil,
    Plus,
    Search,
    Trash2,
} from "lucide-react";
import { ShortcutForm } from "./form.tsx";
import { useShortcuts } from "./use-shortcuts.ts";
import { SudoButton } from "@sudoui-react/button/styled";

function SiteIcon({ url }: { url: string }) {
    const host = new URL(url).hostname;
    let Icon;
    if (host === "www.linkedin.com") {
        Icon = BriefcaseBusiness;
    } else if (host === "www.indeed.com") {
        Icon = Search;
    } else if (host === "www.glassdoor.com") {
        Icon = Building2;
    } else {
        Icon = Globe2;
    }
    return (
        <Icon
            size={19}
            aria-hidden="true"
        />
    );
}

export function JobSites({ browser }: { browser: Pick<BrowserAPI, "readShortcuts" | "saveShortcuts" | "tab"> }) {
    const { sites, saved, busy, locked, error, editing, managing, actions, dragProps, add, list } =
        useShortcuts(browser);
    const ShortcutIcon = sites.length ? ListOrdered : Plus;
    if (saved === undefined) {
        return <p role="status">Loading shortcuts…</p>;
    }
    return (
        <section
            aria-labelledby="site-heading"
            aria-busy={busy}
        >
            <header className="gh-site-heading">
                <h2 id="site-heading">Job sites</h2>
                {saved && (
                    <SudoButton
                        type="button"
                        size="small"
                        variant="ghost"
                        isDisabled={locked}
                        onClick={actions.toggleManagement}
                    >
                        {managing ? (
                            <>
                                <Check size={16} />
                                Done
                            </>
                        ) : (
                            <>
                                <ShortcutIcon size={16} />
                                {sites.length ? "Manage shortcuts" : "Add shortcut"}
                            </>
                        )}
                    </SudoButton>
                )}
            </header>
            {saved === null && <p role="alert">Could not load your shortcuts. Showing the default sites.</p>}
            {error && <p role="alert">{error}</p>}
            {managing ? (
                <>
                    <div
                        ref={add}
                        hidden={!!editing}
                    >
                        <ShortcutForm
                            sites={sites}
                            busy={busy}
                            submit={actions.append}
                        />
                    </div>
                    <ol
                        className="gh-site-list"
                        ref={list}
                    >
                        {sites.map((site, index) => {
                            const { name, url } = site;
                            if (editing === url) {
                                return (
                                    <li
                                        key={url}
                                        tabIndex={-1}
                                    >
                                        <ShortcutForm
                                            sites={sites}
                                            site={site}
                                            busy={busy}
                                            cancel={() => void actions.finishEdit(index)}
                                            submit={(value) => actions.replace(index, value)}
                                        />
                                    </li>
                                );
                            }
                            return (
                                <li
                                    key={url}
                                    tabIndex={-1}
                                    {...dragProps(index)}
                                >
                                    <SiteIcon url={url} />
                                    <span>
                                        <strong>{name}</strong>
                                        <small title={url}>{url}</small>
                                    </span>
                                    <button
                                        type="button"
                                        disabled={locked}
                                        aria-label={"Edit " + name}
                                        title="Edit shortcut"
                                        onClick={() => void actions.edit(url)}
                                    >
                                        <Pencil size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={locked || index === 0}
                                        aria-label={"Move " + name + " up"}
                                        title="Move up"
                                        onClick={() => void actions.change(index, index - 1)}
                                    >
                                        <ArrowUp size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={locked || index === sites.length - 1}
                                        aria-label={"Move " + name + " down"}
                                        title="Move down"
                                        onClick={() => void actions.change(index, index + 1)}
                                    >
                                        <ArrowDown size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={locked}
                                        aria-label={"Remove " + name}
                                        title="Remove shortcut"
                                        onClick={() => void actions.change(index)}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </>
            ) : (
                <div className="gh-sites">
                    {sites.map(({ name, url }, index) => (
                        <button
                            key={url}
                            type="button"
                            title={url}
                            {...dragProps(index)}
                            onClick={() => void browser.tab({ action: "new", url })}
                        >
                            <SiteIcon url={url} />
                            <span>{name}</span>
                            <ArrowUpRight
                                size={15}
                                aria-hidden="true"
                            />
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
}
