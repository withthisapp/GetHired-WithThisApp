/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Contacts
 */

import { contactLimit, contacts, type Contact, type Details } from "@get-hired/career-profile";

export function ContactFields({ details, disabled }: { details: Details; disabled: boolean }) {
    return <>{(Object.keys(contacts) as Contact[]).map(k => <label key={k}>{contacts[k]}
        <input name={k} defaultValue={details[k]} disabled={disabled} maxLength={contactLimit}/>
    </label>)}</>;
}
