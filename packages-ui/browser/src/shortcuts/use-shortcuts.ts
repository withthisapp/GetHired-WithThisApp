/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Shortcuts
 * @description Use Shortcuts
 */

import { defaultShortcuts, type BrowserAPI, type SiteShortcut } from "@get-hired/browser-core";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";

export function useShortcuts(browser: Pick<BrowserAPI, "readShortcuts" | "saveShortcuts">) {
    const [saved, setSaved] = useState<SiteShortcut[] | null>();
    const [managing, setManaging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [editing, setEditing] = useState<string>();
    const dragging = useRef<number | undefined>(undefined);
    const [target, setTarget] = useState<number>();
    const list = useRef<HTMLOListElement>(null);
    const add = useRef<HTMLDivElement>(null);

    const [attempt, retry] = useState(0);
    useEffect(() => {
        let active = true;
        void browser
            .readShortcuts()
            .catch(() => null)
            .then((result) => {
                if (active) {
                    setSaved(result);
                }
            });
        return () => {
            active = false;
        };
    }, [browser, attempt]);

    async function save(next: SiteShortcut[]) {
        if (busy) {
            return false;
        }
        setBusy(true);
        setError("");
        const ok = await browser.saveShortcuts(next).catch(() => false);
        if (ok) {
            setSaved(next);
        } else {
            setError("Could not save shortcuts. Please try again.");
        }
        setBusy(false);
        return ok;
    }

    const sites = saved ?? defaultShortcuts;

    const locked = busy || editing !== undefined;

    function focusRow(index: number) {
        requestAnimationFrame(() => {
            const row = list.current?.children[index];
            if (row instanceof HTMLElement) {
                row.focus();
            } else {
                add.current?.querySelector("input")?.focus();
            }
        });
    }

    async function change(index: number, destination?: number) {
        if (locked || index === destination) {
            return;
        }
        const next = sites.slice();
        const [site] = next.splice(index, 1);
        if (!site) {
            return;
        }
        if (destination !== undefined) {
            next.splice(destination, 0, site);
        }
        if ((await save(next)) && managing) {
            focusRow(destination ?? Math.min(index, next.length - 1));
        }
    }

    function clearDrag() {
        dragging.current = undefined;
        setTarget(undefined);
    }

    function dragProps(index: number): HTMLAttributes<HTMLElement> {
        const source = dragging.current;
        if (locked || !saved || sites.length < 2) {
            return {};
        }
        const getDropClass = () => {
            if (target === index && source !== undefined && source !== index) {
                if (source < index) {
                    return "gh-drop-after";
                }
                return "gh-drop-before";
            }
            return undefined;
        };
        return {
            draggable: true,
            className: getDropClass(),
            onDragStart(event) {
                dragging.current = index;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-get-hired-shortcut", String(index));
            },
            onDragOver(event) {
                if (dragging.current === undefined) {
                    return;
                }
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setTarget(index);
            },
            onDragLeave(event) {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
                    return;
                }
                setTarget((current) => (current === index ? undefined : current));
            },
            onDrop(event) {
                const from = dragging.current;
                if (from === undefined) {
                    return;
                }
                event.preventDefault();
                clearDrag();
                void change(from, index);
            },
            onDragEnd: clearDrag,
        };
    }

    function toggleManagement() {
        setManaging(!managing);
        setError("");
    }

    function edit(url: string) {
        setEditing(url);
        setError("");
    }

    function finishEdit(index: number) {
        setEditing(undefined);
        setError("");
        focusRow(index);
    }

    async function replace(index: number, site: SiteShortcut) {
        if (!(await save(sites.with(index, site)))) {
            return false;
        }
        finishEdit(index);
        return true;
    }
    return {
        sites,
        saved,
        busy,
        locked,
        error,
        editing,
        managing,
        add,
        list,
        dragProps,
        actions: {
            retry() {
                setSaved(undefined);
                retry(attempt + 1);
            },
            toggleManagement,
            edit,
            finishEdit,
            replace,
            change,
            append: (site: SiteShortcut) => save([...sites, site]),
        },
    };
}
