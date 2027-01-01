/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Chat
 */

import { preview } from "./proposal.ts";
import type { useProfileChat } from "./state.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./chat.css";

export default function Chat({ chat }: { chat: ReturnType<typeof useProfileChat> }) {
    const { profile, history, item, batch, busy, error, confirm } = chat;
    const review = profile && item && preview(profile, item.change);
    const log = useRef<HTMLDivElement>(null);
    const card = useRef<HTMLElement>(null);
    const following = useRef(true);
    const [unread, notify] = useState(false);
    function latest() {
        const region = log.current;
        if (region) {
            region.scrollTop = card.current?.offsetTop ?? region.scrollHeight;
            following.current = true;
            notify(false);
        }
    }
    useEffect(() => {
        const region = log.current;
        if (!region) {
            return;
        }
        if (following.current) {
            latest();
        } else {
            notify(true);
        }
    }, [history]);

    return (
        <>
            <header className="gh-launch">
                <h1>Profile Agent</h1>
                <SudoButton type="button" variant="ghost" isDisabled={!!busy} onClick={chat.close}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    {history.length ? "End chat" : "Back to links"}
                </SudoButton>
            </header>
            {unread && (
                <button type="button" className="cp-link" onClick={latest}>
                    Show latest reply
                </button>
            )}
            <div
                className="cp-chat-log"
                ref={log}
                onScroll={(event) => {
                    const box = event.currentTarget;
                    const end = card.current?.offsetTop ?? box.scrollHeight;
                    following.current = box.scrollTop + box.clientHeight >= end - 24;
                    if (following.current) {
                        notify(false);
                    }
                }}
                role="log"
                aria-label="Conversation"
            >
                {!history.length && (
                    <p>
                        Describe what you want to change. Mention a company, project or accomplishment to help identify
                        the right experience.
                    </p>
                )}
                {history.map(({ message, reply, items, reviewed }, i) => {
                    const done = items.filter((suggestion) => suggestion.status !== "Pending");
                    return (
                        <div key={i}>
                            <p className="cp-chat-user">
                                <strong>You</strong>
                                {message}
                            </p>
                            <p>
                                <strong>Profile Agent</strong>
                                {reply}
                            </p>
                            {reviewed && (
                                <p className="cp-chat-coverage">
                                    Reviewed {reviewed.entries} of {reviewed.totalEntries} experiences
                                    {" · "}
                                    {reviewed.bullets} of {reviewed.totalBullets} bullets
                                    {(reviewed.entries < reviewed.totalEntries ||
                                        reviewed.bullets < reviewed.totalBullets) &&
                                        " · Partial review. Ask about a specific experience to check more."}
                                </p>
                            )}
                            {items.length === 1 && done.length === 1 && (
                                <p>
                                    <strong>
                                        {done[0]!.status === "Saved" ? "Saved to profile" : done[0]!.status}
                                    </strong>
                                    {done[0]!.text}
                                </p>
                            )}
                            {items.length > 1 && done.length > 0 && (
                                <details className="cp-chat-decisions">
                                    <summary>
                                        {done.filter((suggestion) => suggestion.status === "Saved").length} saved
                                        {" · "}
                                        {done.filter((suggestion) => suggestion.status === "Skipped").length} skipped
                                        {" · "}
                                        {items.length - done.length} pending
                                        {(["Replaced", "Outdated"] as const).map((state) => {
                                            const count = done.filter(
                                                (suggestion) => suggestion.status === state,
                                            ).length;
                                            return count ? " · " + count + " " + state.toLowerCase() : "";
                                        })}
                                    </summary>
                                    {done.map((suggestion, index) => (
                                        <p key={index}>
                                            <strong>{suggestion.status}</strong>
                                            {suggestion.text}
                                        </p>
                                    ))}
                                </details>
                            )}
                        </div>
                    );
                })}
                {review && batch && (
                    <section className="cp-chat-review" ref={card}>
                        {batch.items.length > 1 && (
                            <div className="cp-chat-progress">
                                Suggestion {batch.items.indexOf(item) + 1} of {batch.items.length}
                                <progress
                                    aria-label="Suggestions reviewed"
                                    value={batch.items.indexOf(item)}
                                    max={batch.items.length}
                                />
                            </div>
                        )}
                        <h2>{review.title}</h2>
                        {review.before && (
                            <p>
                                <strong>Current</strong>
                                {review.before}
                            </p>
                        )}
                        <p>
                            <strong>Proposed</strong>
                            {review.after}
                        </p>
                        {review.note && <p>{review.note}</p>}
                        <div className="cp-chat-actions">
                            <SudoButton type="button" variant="ghost" isDisabled={!!busy} onClick={chat.skip}>
                                Skip
                            </SudoButton>
                            <SudoButton type="button" isDisabled={!!busy} onClick={() => void confirm()}>
                                <Check size={16} aria-hidden="true" />
                                Confirm update
                            </SudoButton>
                        </div>
                    </section>
                )}
            </div>
            {busy && (
                <p role="status">
                    {busy === "saving" ? (
                        "Saving…"
                    ) : (
                        <>
                            Waiting for Profile Agent…
                            <SudoButton type="button" variant="ghost" onClick={chat.cancel}>
                                Cancel
                            </SudoButton>
                        </>
                    )}
                </p>
            )}
            {error && <p role="alert">{error}</p>}
        </>
    );
}
