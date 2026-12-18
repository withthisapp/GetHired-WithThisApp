/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Shortcuts
 * @description Form
 */

import type { SiteShortcut } from "@get-hired/browser-core";
import { addressURL } from "@get-hired/browser-navigation/url";
import { Check, Plus } from "lucide-react";
import { useId, useState, useRef } from "react";
import { SudoButton } from "@sudoui-react/button/styled";

export function ShortcutForm({
    sites,
    site,
    busy,
    submit,
    cancel,
}: {
    sites: SiteShortcut[];
    site?: SiteShortcut;
    busy: boolean;
    submit: (value: SiteShortcut) => Promise<boolean>;
    cancel?: () => void;
}) {
    const link = useRef<HTMLInputElement>(null);
    const [invalid, setInvalid] = useState("");
    const errorId = useId();

    return (
        <form
            className="gh-site-form"
            onSubmit={(event) => {
                void (async () => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const url = addressURL(link.current!.value);
                    if (!url || sites.some((other) => other.url === url && other.url !== site?.url)) {
                        setInvalid(url ? "This link is already in your shortcuts." : "Enter an HTTPS link.");
                        link.current?.focus();
                        return;
                    }
                    setInvalid("");
                    const label = new FormData(form).get("name");
                    const name = (typeof label === "string" ? label.trim() : "") || new URL(url).hostname;
                    if ((await submit({ name, url })) && !site) {
                        form.reset();
                        link.current?.focus();
                    }
                })().catch(reportError);
            }}
        >
            <label>
                Name (optional)
                <input
                    name="name"
                    autoComplete="off"
                    placeholder="Company careers"
                    defaultValue={site?.name}
                    autoFocus={!!site}
                    readOnly={busy}
                />
            </label>
            <label>
                Website address
                <input
                    ref={link}
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    defaultValue={site?.url}
                    readOnly={busy}
                    placeholder="https://example.com/jobs"
                    aria-invalid={!!invalid}
                    aria-describedby={invalid ? errorId : undefined}
                    onChange={() => void setInvalid("")}
                />
            </label>
            <div className="gh-site-actions">
                {cancel && (
                    <SudoButton
                        type="button"
                        variant="ghost"
                        isDisabled={busy}
                        onClick={cancel}
                    >
                        Cancel
                    </SudoButton>
                )}
                <SudoButton
                    type="submit"
                    isDisabled={busy}
                >
                    {site ? (
                        <>
                            <Check size={16} />
                            Save changes
                        </>
                    ) : (
                        <>
                            <Plus size={16} />
                            Add shortcut
                        </>
                    )}
                </SudoButton>
            </div>
            {invalid && (
                <p
                    id={errorId}
                    role="alert"
                >
                    {invalid}
                </p>
            )}
        </form>
    );
}
