/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Root
 * @description Environment
 */

import { defaultShortcuts, type BrowserAPI, type SiteShortcut } from "@get-hired/browser-core";
import { addressURL, environmentInput } from "@get-hired/browser-navigation/url";
import { SudoButton } from "@sudoui-react/button/styled";
import {
    ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, BriefcaseBusiness, Building2, Check, Globe2,
    Link2, ListOrdered, Pencil, Plus, Search, Sparkles, Trash2
} from "lucide-react";
import { useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import "./environment.css";

function SiteIcon({ url }: { url: string }) {
    const host = new URL(url).hostname;
    const Icon = host === "www.linkedin.com" ? BriefcaseBusiness : host === "www.indeed.com" ? Search :
        host === "www.glassdoor.com" ? Building2 : Globe2;
    return <Icon size={19} aria-hidden="true" />;
}

function ShortcutForm({ sites, site, busy, submit, cancel }: {
    sites: SiteShortcut[];
    site?: SiteShortcut;
    busy: boolean;
    submit: (value: SiteShortcut) => Promise<boolean>;
    cancel?: () => void;
}) {
    const link = useRef<HTMLInputElement>(null);
    const [invalid, setInvalid] = useState("");
    const errorId = useId();

    return <form className="gh-site-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const url = addressURL(link.current!.value);
        if (!url || sites.some(other => other.url === url && other.url !== site?.url)) {
            setInvalid(url ? "This link is already in your shortcuts." : "Enter an HTTPS link.");
            link.current?.focus();
            return;
        }
        setInvalid("");
        const name = String(new FormData(form).get("name") ?? "").trim() || new URL(url).hostname;
        if (await submit({ name, url }) && !site) {
            form.reset();
            link.current?.focus();
        }
    }}>
        <label>Name (optional)<input name="name" autoComplete="off" placeholder="Company careers"
            defaultValue={site?.name} autoFocus={!!site} readOnly={busy} /></label>
        <label>Website address<input ref={link} inputMode="url" autoComplete="off" spellCheck={false}
            defaultValue={site?.url} readOnly={busy} placeholder="https://example.com/jobs" aria-invalid={!!invalid}
            aria-describedby={invalid ? errorId : undefined} onChange={() => setInvalid("")} /></label>
        <div className="gh-site-actions">
            {cancel && <SudoButton type="button" variant="ghost" isDisabled={busy} onClick={cancel}>Cancel</SudoButton>}
            <SudoButton type="submit" isDisabled={busy}>
                {site ? <><Check size={16} />Save changes</> : <><Plus size={16} />Add shortcut</>}
            </SudoButton>
        </div>
        {invalid && <p id={errorId} role="alert">{invalid}</p>}
    </form>;
}

function JobSites({ browser }: { browser: BrowserAPI }) {
    const [saved, setSaved] = useState<SiteShortcut[] | null>();
    const [managing, setManaging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [editing, setEditing] = useState<string>();
    const dragging = useRef<number | undefined>(undefined);
    const [target, setTarget] = useState<number>();
    const list = useRef<HTMLOListElement>(null);
    const add = useRef<HTMLDivElement>(null);

    useEffect(() => {
        void browser.readShortcuts().then(setSaved).catch(() => setSaved(null));
    }, [browser]);

    async function save(next: SiteShortcut[]) {
        if (busy) return false;
        setBusy(true);
        setError("");
        const ok = await browser.saveShortcuts(next).catch(() => false);
        if (ok) setSaved(next);
        else setError("Could not save shortcuts. Please try again.");
        setBusy(false);
        return ok;
    }

    if (saved === undefined) return <p role="status">Loading shortcuts…</p>;
    const sites = saved ?? defaultShortcuts;

    const locked = busy || editing !== undefined;

    function focusRow(index: number) {
        requestAnimationFrame(() => {
            const row = list.current?.children[index];
            if (row instanceof HTMLElement) row.focus();
            else add.current?.querySelector("input")?.focus();
        });
    }

    async function change(index: number, destination?: number) {
        if (locked || index === destination) return;
        const next = sites.slice();
        const [site] = next.splice(index, 1);
        if (destination !== undefined) next.splice(destination, 0, site);
        if (await save(next) && managing) focusRow(destination ?? Math.min(index, next.length - 1));
    }

    function clearDrag() {
        dragging.current = undefined;
        setTarget(undefined);
    }

    function dragProps(index: number): HTMLAttributes<HTMLElement> {
        const source = dragging.current;
        if (locked || !saved || sites.length < 2) return {};
        return {
            draggable: true,
            className: target === index && source !== undefined && source !== index
                ? source < index ? "gh-drop-after" : "gh-drop-before" : undefined,
            onDragStart(event) {
                dragging.current = index;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-get-hired-shortcut", String(index));
            },
            onDragOver(event) {
                if (dragging.current === undefined) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setTarget(index);
            },
            onDragLeave(event) {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                setTarget(current => current === index ? undefined : current);
            },
            onDrop(event) {
                const from = dragging.current;
                if (from === undefined) return;
                event.preventDefault();
                clearDrag();
                void change(from, index);
            },
            onDragEnd: clearDrag,
        };
    }

    return <section aria-labelledby="site-heading" aria-busy={busy}>
        <header className="gh-site-heading">
            <h2 id="site-heading">Job sites</h2>
            {saved && <SudoButton type="button" size="small" variant="ghost" isDisabled={locked}
                onClick={() => { setManaging(!managing); setError(""); }}>
                {managing ? <><Check size={16} />Done</> : <><ListOrdered size={16} />Manage shortcuts</>}
            </SudoButton>}
        </header>
        {saved === null && <p role="alert">Could not load your shortcuts. Showing the default sites.</p>}
        {error && <p role="alert">{error}</p>}
        {managing ? <>
            <div ref={add} hidden={!!editing}>
                <ShortcutForm sites={sites} busy={busy} submit={site => save([...sites, site])} />
            </div>
            <ol className="gh-site-list" ref={list}>
                {sites.map((site, index) => {
                    const { name, url } = site;
                    if (editing === url) return <li key={url} tabIndex={-1}>
                        <ShortcutForm sites={sites} site={site} busy={busy}
                            cancel={() => { setEditing(undefined); setError(""); focusRow(index); }}
                            submit={async value => {
                                const next = sites.slice();
                                next[index] = value;
                                if (!await save(next)) return false;
                                setEditing(undefined);
                                focusRow(index);
                                return true;
                            }} />
                    </li>;
                    return <li key={url} tabIndex={-1} {...dragProps(index)}>
                        <SiteIcon url={url} />
                        <span><strong>{name}</strong><small title={url}>{url}</small></span>
                        <button type="button" disabled={locked} aria-label={"Edit " + name}
                            title="Edit shortcut" onClick={() => { setEditing(url); setError(""); }}><Pencil size={16} /></button>
                        <button type="button" disabled={locked || index === 0} aria-label={"Move " + name + " up"}
                            title="Move up" onClick={() => change(index, index - 1)}><ArrowUp size={16} /></button>
                        <button type="button" disabled={locked || index === sites.length - 1} aria-label={"Move " + name + " down"}
                            title="Move down" onClick={() => change(index, index + 1)}><ArrowDown size={16} /></button>
                        <button type="button" disabled={locked} aria-label={"Remove " + name}
                            title="Remove shortcut" onClick={() => change(index)}><Trash2 size={16} /></button>
                    </li>;
                })}
            </ol>
        </> : <div className="gh-sites">
            {sites.map(({ name, url }, index) => <button key={url} type="button" title={url} {...dragProps(index)}
                onClick={() => browser.tab({ action: "new", url })}>
                <SiteIcon url={url} /><span>{name}</span><ArrowUpRight size={15} aria-hidden="true" />
            </button>)}
            {!sites.length && <p>Choose Manage shortcuts to add a job site.</p>}
        </div>}
    </section>;
}

export function Environment({ browser, address, children, busy, send }: {
    browser: BrowserAPI; address: RefObject<HTMLInputElement | null>;
    children?: ReactNode; busy: boolean; send: (message: string) => Promise<boolean>;
}) {
    const [draft, setDraft] = useState("");
    const [error, setError] = useState("");
    const target = environmentInput(draft);
    const message = target.kind === "message" || (children && target.kind === "empty");
    const Icon = message ? Sparkles : Link2;

    return <article className={children ? "gh-environment cp-chat" : "gh-environment"}>
        {children || <h1><label htmlFor="job-link">Open a link or ask Profile Agent</label></h1>}
        <form className="gh-open-link" onSubmit={async event => {
            event.preventDefault();
            if (busy || target.kind === "empty") return;
            if (target.kind === "link") {
                setDraft("");
                browser.tab({ action: "new", url: target.url });
            } else if (target.kind === "invalid" || target.message.length > 4000) {
                setError(target.kind === "invalid" ? "Check the HTTPS link or remove it from your message." :
                    "Shorten your message to 4,000 characters.");
                address.current?.focus();
            } else if (await send(target.message)) setDraft("");
        }}>
            <Icon size={20} aria-hidden="true" />
            <input id="job-link" ref={address} autoFocus autoComplete="off" spellCheck={false}
                aria-label={children ? "Open a link or ask Profile Agent" : undefined}
                placeholder="Paste a job link or ask a career question" aria-invalid={!!error}
                aria-describedby={error ? "job-link-error" : "chat-sharing"} value={draft} readOnly={busy}
                onChange={event => { setDraft(event.target.value); setError(""); }} />
            <SudoButton type="submit" isDisabled={busy || target.kind === "empty"}>
                {message ? "Send" : "Open"} <ArrowRight size={17} aria-hidden="true" />
            </SudoButton>
        </form>
        {error && <p id="job-link-error" role="alert">{error}</p>}
        <p id="chat-sharing">{children
            ? "OpenAI receives messages, matching work and project details and up to five prior exchanges. End chat to clear the conversation."
            : "Links open in a new tab. Ask Profile Agent to improve one bullet or review your work and projects with OpenAI."}</p>
        {!children && <JobSites browser={browser} />}
    </article>;
}
