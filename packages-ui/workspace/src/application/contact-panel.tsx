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
    const { details, warning } = contactInfo;
    return (
        <>
            {active && <ApplicationPreferences answers={answers} />}
            {active && warning && <p role="alert">{warning}</p>}
            {active && details === undefined && <p role="status">Loading contact details…</p>}
            {active && details === null && (
                <>
                    <p role="alert">Could not read contact details.</p>
                    <SudoButton
                        type="button"
                        onClick={() => void contactInfo.load()}
                    >
                        Retry
                    </SudoButton>
                </>
            )}
            {details && (
                <form
                    hidden={!active}
                    autoComplete="off"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (busy) {
                            return;
                        }
                        const values = applicationDetails(event.currentTarget);
                        void saveContacts(values, onSaved).catch(reportError);
                    }}
                >
                    <p>
                        Stored locally without extra encryption. Shared with Career profile. Only selected contacts
                        appear on resumes. Clear a field and save to remove it.
                    </p>
                    <ContactFields
                        key={JSON.stringify(details)}
                        details={details}
                        disabled={busy}
                    />
                    <SudoButton
                        type="submit"
                        isDisabled={busy}
                    >
                        Save details
                    </SudoButton>
                </form>
            )}
        </>
    );
}
