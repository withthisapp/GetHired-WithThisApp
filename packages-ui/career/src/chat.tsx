/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Chat
 */

import { chatEntry, entryLabels, type CareerChange, type CareerProfile, type Experience } from "@get-hired/career-profile";
import type { useProfileChat } from "./state.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useRef } from "react";
import "./chat.css";

function describe(fields: Omit<Experience, "id">) {
    const { kind, title, organization, start, end, summary } = chatEntry(fields);
    return [entryLabels[kind], title, organization ?? "Independent", (start || "Unknown start") + " – " +
        (end || "Unknown end"), summary].filter(Boolean).join(" · ");
}

export function preview(profile: CareerProfile, change: CareerChange) {
    if (change.action === "addExperience" || change.action === "editExperience") {
        const current = change.action === "editExperience" ? profile.experiences.find(e => e.id === change.id) : undefined;
        const count = profile.facts.filter(f => f.experienceId === current?.id && f.status === "confirmed").length;
        return {
            title: current ? "Edit experience" : "Add experience", before: current && describe(current),
            after: describe(change.fields), note: count ? "Confirmed bullets that will need review again: " + count : undefined
        };
    }
    if (change.action === "addFact" || change.action === "editFact") {
        const current = change.action === "editFact" ? profile.facts.find(f => f.id === change.id) : undefined;
        const owner = profile.experiences.find(e => e.id === (change.action === "addFact" ? change.experienceId : current?.experienceId))!;
        const target = describe({ ...owner, summary: "" });
        return {
            title: (current ? "Edit bullet · " : "Add bullet · ") + target, before: current?.statement,
            after: change.fields.statement, note: "Review this bullet separately before using it in a resume."
        };
    }
    throw new Error("Unexpected proposal");
}

export default function Chat({ chat }: { chat: ReturnType<typeof useProfileChat> }) {
    const { profile, history, item, batch, busy, error, confirm } = chat;
    const review = profile && item && preview(profile, item.change);
    const log = useRef<HTMLDivElement>(null);
    const card = useRef<HTMLElement>(null);
    useEffect(() => {
        const region = log.current;
        if (!region) return;
        region.scrollTop = card.current ? card.current.offsetTop : region.scrollHeight;
    }, [history]);

    return <>
        <header className="gh-launch">
            <h1>Profile Agent</h1>
            <SudoButton type="button" variant="ghost" isDisabled={!!busy} onClick={chat.close}>
                <ArrowLeft size={16} aria-hidden="true" />{history.length ? "End chat" : "Back to links"}
            </SudoButton>
        </header>
        <div className="cp-chat-log" ref={log} role="log" aria-label="Conversation">
            {!history.length && <p>Describe what you want to change. Mention a company, project or accomplishment
                to help identify the right experience.</p>}
            {history.map(({ message, reply, items, reviewed }, i) => {
                const done = items.filter(item => item.status !== "Pending");
                return <div key={i}>
                    <p className="cp-chat-user"><strong>You</strong>{message}</p>
                    <p><strong>Profile Agent</strong>{reply}</p>
                    {reviewed && <p className="cp-chat-coverage">Reviewed {reviewed.entries} of {reviewed.totalEntries} experiences
                        {" · "}{reviewed.bullets} of {reviewed.totalBullets} bullets
                        {(reviewed.entries < reviewed.totalEntries || reviewed.bullets < reviewed.totalBullets)
                            && " · Partial review. Ask about a specific experience to check more."}</p>}
                    {items.length === 1 && done.length === 1 && <p>
                        <strong>{done[0].status === "Saved" ? "Saved to profile" : done[0].status}</strong>{done[0].text}</p>}
                    {items.length > 1 && done.length > 0 && <details className="cp-chat-decisions">
                        <summary>{done.filter(item => item.status === "Saved").length} saved
                            {" · "}{done.filter(item => item.status === "Skipped").length} skipped
                            {" · "}{items.length - done.length} pending</summary>
                        {done.map((item, index) => <p key={index}><strong>{item.status}</strong>{item.text}</p>)}
                    </details>}
                </div>;
            })}
            {review && item && batch && <section className="cp-chat-review" ref={card}>
                {batch.items.length > 1 && <div className="cp-chat-progress">
                    Suggestion {batch.items.indexOf(item) + 1} of {batch.items.length}
                    <progress aria-label="Suggestions reviewed" value={batch.items.indexOf(item)} max={batch.items.length} />
                </div>}
                <h2>{review.title}</h2>
                {review.before && <p><strong>Current</strong>{review.before}</p>}
                <p><strong>Proposed</strong>{review.after}</p>
                {review.note && <p>{review.note}</p>}
                <div className="cp-chat-actions">
                    <SudoButton type="button" variant="ghost" isDisabled={!!busy} onClick={chat.skip}>Skip</SudoButton>
                    <SudoButton type="button" isDisabled={!!busy} onClick={confirm}>
                        <Check size={16} aria-hidden="true" />Confirm update
                    </SudoButton>
                </div>
            </section>}
        </div>
        {busy && <p role="status">{busy === "saving" ? "Saving…" : <>Waiting for Profile Agent…
            <SudoButton type="button" variant="ghost" onClick={chat.cancel}>Cancel</SudoButton></>}</p>}
        {error && <p role="alert">{error}</p>}
    </>;
}
