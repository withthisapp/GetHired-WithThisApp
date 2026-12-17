/**
 * @author GetHired Contributers
 * @package UI Career
 * @namespace Root
 * @description Preferences
 */

import type { Preferences } from "@get-hired/career-profile/resume";
import { useState } from "react";
import { SudoButton } from "@sudoui-react/button/styled";

export function ResumePreferences({ value, save }: { value: Preferences; save: (next: Preferences) => Promise<boolean> }) {
    const [draft, set] = useState(value);
    const [status, notify] = useState("");
    const [busy, lock] = useState(false);
    function edit(patch: Partial<Preferences>) {
        set({ ...draft, ...patch });
        notify("");
    }
    return <details className="cp-panel cp-defaults">
        <summary>Resume preferences <small>{value.pages === "auto" ? "Auto" : value.pages === 1 ? "One page" : "Two pages"} · {value.template} · {value.paper}</small></summary>
        <fieldset className="cp-editor" disabled={busy}>
            <label>Preferred length<select value={draft.pages} onChange={e =>
                edit({ pages: e.target.value === "auto" ? "auto" : e.target.value === "1" ? 1 : 2 })}>
                <option value="auto">Auto</option><option value="1">One page</option><option value="2">Two pages</option>
            </select></label>
            <label>Default template<select value={draft.template} onChange={e => edit({ template: e.target.value as Preferences["template"] })}>
                <option>Classic</option><option>Modern</option><option>Compact</option>
            </select></label>
            <label>Paper size<select value={draft.paper} onChange={e => edit({ paper: e.target.value === "A4" ? "A4" : "Letter" })}>
                <option>Letter</option><option>A4</option>
            </select></label>
            <label className="cp-check"><input type="checkbox" checked={draft.optimize}
                onChange={e => edit({ optimize: e.target.checked })}/>Optimize layout automatically</label>
            <small>Auto chooses one or two pages locally. Defaults apply to new resumes.</small>
            <label className="cp-check"><input type="checkbox" checked={draft.prepare}
                onChange={e => edit({ prepare: e.target.checked })}/>Prepare applications automatically</label>
            <small>On supported job sites, send detected postings and confirmed experience to OpenAI while browsing.
                Up to four paid requests per new job. No contact fields, form values, automatic fills or submissions.
                Store job materials locally. Turn off to use manual review.</small>
            <SudoButton type="button" size="small" isDisabled={busy} onClick={async () => {
                lock(true);
                notify(await save(draft).catch(() => false) ? "Preferences saved." : "Could not save preferences.");
                lock(false);
            }}>Save preferences</SudoButton>
            {status && <small role="status">{status}</small>}
        </fieldset>
    </details>;
}
