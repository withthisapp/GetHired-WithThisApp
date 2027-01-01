/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Contact Panel
 */

import { ApplicationPreferences } from "@get-hired/ui-career/answers";
import { applicationDetails, ContactFields } from "@get-hired/ui-career/contacts";
import type { ContactInfo, SavedAnswers } from "@get-hired/ui-career/state";
import { SudoButton } from "@sudoui-react/button/styled";
import { useState } from "react";
import type { useAssistant } from "./use-assistant.ts";

export function ContactPanel({
    active,
    answers,
    contactInfo,
    saveContacts,
    busy,
    onSaved,
}: {
    active: boolean;
    answers: SavedAnswers;
    contactInfo: ContactInfo;
    saveContacts: ReturnType<typeof useAssistant>["saveContacts"];
    busy: boolean;
    onSaved(): void;
}) {
    const { details } = contactInfo;
    const [original, pin] = useState<ContactInfo["details"]>();
    const source = original ?? details;
    const stale = !!original && JSON.stringify(original) !== JSON.stringify(details);
    return (
        <>
            {active && <ApplicationPreferences answers={answers} />}
            {active && details === undefined && <p role="status">Loading contact details…</p>}
            {active && details === null && (
                <>
                    <p role="alert">Could not read contact details.</p>
                    <SudoButton type="button" onClick={() => void contactInfo.load()}>
                        Retry
                    </SudoButton>
                </>
            )}
            {source && (
                <form
                    hidden={!active}
                    autoComplete="off"
                    onChange={() => void pin(source)}
                    onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest(".ap-rules button")) {
                            pin(source);
                        }
                    }}
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (busy || stale) {
                            return;
                        }
                        const values = applicationDetails(event.currentTarget);
                        void saveContacts(values, () => {
                            pin(undefined);
                            onSaved();
                        }).catch(reportError);
                    }}
                >
                    <p>
                        Stored locally without extra encryption. Shared with Career profile. Only selected contacts
                        appear on resumes. Clear a field and save to remove it.
                    </p>
                    {stale && details && (
                        <p role="alert">
                            Details changed elsewhere. Copy your edits before reloading.
                            <button
                                type="button"
                                className="ga-link"
                                disabled={busy}
                                onClick={() => void pin(undefined)}
                            >
                                Discard edits and reload
                            </button>
                        </p>
                    )}
                    <ContactFields key={JSON.stringify(source)} details={source} disabled={busy} />
                    <SudoButton type="submit" isDisabled={busy || stale}>
                        Save details
                    </SudoButton>
                </form>
            )}
        </>
    );
}
