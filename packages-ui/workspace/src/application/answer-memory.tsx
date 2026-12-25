/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Answer Memory
 */

import {
    expiration,
    lifetimes,
    type Lifetime,
    type memoryIssue,
    type ApplicationFact,
} from "@get-hired/career-profile/answers";
import { applicationFields as contacts } from "@get-hired/career-profile";
import type { Remember } from "@get-hired/career-application";
import type { ReviewedField } from "./review.ts";
import type { FieldEdits } from "./field-edits.ts";

export function PreviousAnswer({
    saved,
    policy,
    issue,
}: {
    saved: ApplicationFact;
    policy: ReviewedField["policy"];
    issue: ReturnType<typeof memoryIssue>;
}) {
    const { mapping, review } = policy;
    const possible = typeof mapping === "object" && mapping.confirm && !issue;
    const days = Math.ceil((expiration(saved) - Date.now()) / 86400000);
    const getMemoryScope = () => {
        if (saved.jobId) {
            return "Saved for this job";
        }
        if (saved.company) {
            return "Saved for " + saved.company;
        }
        if (possible) {
            return "Possible match";
        }
        if (typeof mapping === "object") {
            return "Matched preference";
        }
        return "Saved preference";
    };

    return (
        <>
            <small className="ga-memory">
                {getMemoryScope()} · {saved.question}
            </small>
            {!issue && !review && (
                <div className="ga-memory-alert">
                    <strong>Previous answer · {saved.answer}</strong>
                    {Number.isFinite(days) && (
                        <small>
                            Review in {days} {days === 1 ? "day" : "days"}
                        </small>
                    )}
                    {typeof mapping === "object" && mapping.convert && (
                        <p>Converted to the requested unit. The original answer stays unchanged.</p>
                    )}
                    {possible && <p>Does this still apply? Use it once or edit your answer below.</p>}
                </div>
            )}
            {saved.condition && <small>Applies to {saved.condition}</small>}
            {issue && (
                <div
                    className="ga-memory-alert"
                    role="status"
                >
                    <strong>{issue === "expired" ? "Has this changed?" : "Two different answers"}</strong>
                    <p>Previously saved · {saved.answer}</p>
                    {saved.proposed && <p>Entered on site · {saved.proposed}</p>}
                    <small>
                        {issue === "expired"
                            ? "This answer expired. Enter a current answer below."
                            : "Automatic reuse is paused. Choose an answer below or resolve it in Application preferences."}
                    </small>
                </div>
            )}
        </>
    );
}

export function AnswerMemory({
    item,
    employer,
    busy,
    edited,
    edits,
}: {
    item: ReviewedField;
    employer: string | undefined;
    busy: boolean;
    edited: boolean;
    edits: Pick<FieldEdits, "setRemember" | "setOptions">;
}) {
    const { setRemember, setOptions } = edits;
    const {
        plan,
        value,
        saved,
        policy: { contact },
    } = item;
    const { scopes, advice, target, save, accepted } = plan;
    const canSave = scopes.length > 0 && (edited || (!saved && !contact));
    const scope = save.remember;
    let suggested: Remember | undefined;
    if (scopes.includes(advice.scope)) {
        suggested = advice.scope;
    } else if (scopes.includes("job")) {
        suggested = "job";
    } else {
        suggested = undefined;
    }
    let scopeLabel;
    if (suggested === "job") {
        scopeLabel = "This job only";
    } else if (suggested === "company") {
        scopeLabel = "This company";
    } else if (suggested === "shared") {
        scopeLabel = "Across jobs";
    } else {
        scopeLabel = "My details";
    }

    return (
        <>
            {canSave && suggested && !scope && !advice.skip && (
                <div className="ga-row ga-suggest">
                    <small>{advice.reason}</small>
                    <button
                        type="button"
                        className="ga-link"
                        disabled={busy}
                        onClick={() => void setRemember(suggested)}
                    >
                        Use suggestion · {scopeLabel}
                    </button>
                </div>
            )}
            {canSave && (
                <label className="ga-remember">
                    Remember this answer
                    <select
                        disabled={busy}
                        value={scope ?? ""}
                        onChange={(e) => void setRemember((e.target.value || undefined) as Remember | undefined)}
                    >
                        <option value="">Use once</option>
                        {contact && scopes.includes(contact) && (
                            <option value={contact}>Update My details · {contacts[contact]}</option>
                        )}
                        {scopes.includes("shared") && <option value="shared">Across jobs</option>}
                        {scopes.includes("company") && <option value="company">Only at {employer}</option>}
                        {scopes.includes("job") && <option value="job">This job only</option>}
                    </select>
                </label>
            )}
            {scope && (
                <small>
                    {plan.automatic && "Automatic · "}Stored locally without extra encryption after a verified fill.
                </small>
            )}
            {plan.previousContact && (
                <label className="ga-replace">
                    <input
                        type="checkbox"
                        disabled={busy}
                        checked={accepted}
                        onChange={(e) => void setOptions({ replace: e.target.checked ? save.replace : undefined })}
                    />
                    Replace “{plan.previousContact}” in My details with “{value}”
                </label>
            )}
            {target && (
                <>
                    {target.condition && <small>Only for this context · {target.condition}</small>}
                    <label className="ga-remember">
                        Ask again
                        <select
                            disabled={busy}
                            value={save.lifetime}
                            onChange={(e) => void setOptions({ lifetime: e.target.value as Lifetime })}
                        >
                            {lifetimes.map((t) => (
                                <option
                                    key={t}
                                    value={t}
                                >
                                    {t === "always" ? "No scheduled reminder" : "After " + t + " days"}
                                </option>
                            ))}
                        </select>
                    </label>
                    {target.previous && (
                        <label className="ga-replace">
                            <input
                                type="checkbox"
                                disabled={busy}
                                checked={accepted}
                                onChange={(e) =>
                                    void setOptions({ replace: e.target.checked ? save.replace : undefined })
                                }
                            />
                            Replace the saved answer “{target.previous.answer}” with “{value}”
                        </label>
                    )}
                </>
            )}
        </>
    );
}
