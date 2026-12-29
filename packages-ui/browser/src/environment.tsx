/**
 * @author GetHired Contributors
 * @package UI Browser
 * @namespace Root
 * @description Environment
 */

import type { BrowserAPI } from "@get-hired/browser-core";
import { environmentInput } from "@get-hired/browser-navigation/url";
import { ArrowRight, Link2, Sparkles } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import { JobSites } from "./shortcuts/sites.tsx";
import { SudoButton } from "@sudoui-react/button/styled";
import "./environment.css";

export function Environment({
    browser,
    address,
    children,
    busy,
    send,
}: {
    browser: BrowserAPI;
    address: RefObject<HTMLInputElement | null>;
    children?: ReactNode;
    busy: boolean;
    send: (message: string) => Promise<boolean>;
}) {
    const [draft, setDraft] = useState("");
    const [error, setError] = useState("");
    const target = environmentInput(draft);
    const message = target.kind === "message" || (children && target.kind === "empty");
    const Icon = message ? Sparkles : Link2;

    return (
        <article className={children ? "gh-environment cp-chat" : "gh-environment"}>
            {children || (
                <h1>
                    <label htmlFor="job-link">Open a link or ask Profile Agent</label>
                </h1>
            )}
            <form
                className="gh-open-link"
                onSubmit={(event) => {
                    void (async () => {
                        event.preventDefault();
                        if (busy || target.kind === "empty") {
                            return;
                        }
                        if (target.kind === "link") {
                            setDraft("");
                            browser.tab({ action: "new", url: target.url });
                        } else if (target.kind === "invalid" || target.message.length > 4000) {
                            setError(
                                target.kind === "invalid"
                                    ? "Check the HTTPS link or remove it from your message."
                                    : "Shorten your message to 4,000 characters.",
                            );
                            address.current?.focus();
                        } else if (await send(target.message)) {
                            setDraft("");
                        }
                    })().catch(reportError);
                }}
            >
                <Icon
                    size={20}
                    aria-hidden="true"
                />
                <input
                    id="job-link"
                    ref={address}
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={children ? "Open a link or ask Profile Agent" : undefined}
                    placeholder="Paste a job link or ask a career question"
                    aria-invalid={!!error}
                    aria-describedby={error ? "job-link-error" : "chat-sharing"}
                    value={draft}
                    readOnly={busy}
                    onChange={(event) => {
                        setDraft(event.target.value);
                        setError("");
                    }}
                />
                <SudoButton
                    type="submit"
                    isDisabled={busy || target.kind === "empty"}
                >
                    {message ? "Send to OpenAI" : "Open"}{" "}
                    <ArrowRight
                        size={17}
                        aria-hidden="true"
                    />
                </SudoButton>
            </form>
            {error && (
                <p
                    id="job-link-error"
                    role="alert"
                >
                    {error}
                </p>
            )}
            <p id="chat-sharing">
                {children
                    ? "OpenAI receives messages, matching work and project details and up to five prior exchanges. End chat to clear the conversation."
                    : "Links open in a new tab. Ask Profile Agent to improve one bullet or review your work and projects with OpenAI."}
            </p>
            {!children && <JobSites browser={browser} />}
        </article>
    );
}
