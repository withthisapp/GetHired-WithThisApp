/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Contacts
 */

import { formText } from "./form-text.ts";
import {
    questionnaireFacts,
    type QuestionnaireFact,
    disclosures,
    payKinds,
    type Eligibility,
    applicationFields,
    contactLimit,
    type ApplicationKey,
    type Details,
} from "@get-hired/career-profile";
import { useState } from "react";
import "./contacts.css";

const groups: [string, ApplicationKey[]][] = [
    [
        "Personal",
        [
            "fullName",
            "firstName",
            "lastName",
            "preferredName",
            "prefix",
            "email",
            "phone",
            "phoneCountry",
            "phoneType",
            "extension",
        ],
    ],
    ["Address", ["street", "city", "region", "country", "postalCode", "fullLocation"]],
    ["Professional", ["headline", "currentCompany", "currentJobTitle", "yearsExperience"]],
    ["Links", ["linkedIn", "github", "website", "portfolio", "otherWebsite"]],
    ["Employment", ["searchStatus", "startDate", "noticePeriod"]],
    ["Location preferences", ["workLocation", "workMode", "relocation", "commute"]],
    ["Application source", ["source", "referrer"]],
];
const hints: Partial<Record<ApplicationKey, string>> = {
    phoneCountry: "United States +1",
    fullLocation: "Defaults to city, region and country",
    currentCompany: "Defaults to your only current role",
    currentJobTitle: "Defaults to your only current role",
    yearsExperience: "From dated work history",
    workLocation: "City and region",
    noticePeriod: "Two weeks",
    workMode: "Remote, hybrid or on-site",
    source: "Used if no source was detected",
};

export function applicationDetails(form: HTMLFormElement): Details {
    const data = new FormData(form);
    const fields = Object.fromEntries(
        groups.flatMap(([, keys]) =>
            keys.flatMap((key) => {
                const value = formText(data.get(key) ?? "").trim();
                return value ? [[key, value]] : [];
            }),
        ),
    );
    const out: Details = fields;
    const get = (name: string, i = 0) => formText(data.getAll(name)[i] ?? "").trim();
    const choice = (name: string, i: number) => get(name, i) as Eligibility["authorized"];
    if (data.has("countryName")) {
        out.eligibility = data.getAll("countryName").map((_, i) => ({
            country: get("countryName", i),
            authorized: choice("authorized", i),
            sponsorshipNow: choice("sponsorshipNow", i),
            sponsorshipLater: choice("sponsorshipLater", i),
            sponsorship: choice("sponsorship", i),
            employer: get("restriction", i) || undefined,
            auto: get("reuseCountry", i) === "yes",
            until: get("expires", i) || undefined,
        }));
    }
    if (data.has("payCountry")) {
        out.compensation = data.getAll("payCountry").map((_, i) => ({
            country: get("payCountry", i),
            kind: get("payKind", i) as (typeof payKinds)[number],
            period: get("payPeriod", i) as "annual" | "monthly" | "hourly",
            currency: get("currency", i).toUpperCase(),
            amount: get("amount", i),
            role: get("payRole", i),
            until: get("payUntil", i),
        }));
    }
    if (data.has("groupName")) {
        out.employment = data.getAll("groupName").map((_, i) => ({
            company: get("groupName", i),
            aliases: get("aliases", i),
            current: choice("current", i),
            agency: get("agency", i),
            previous: choice("previous", i),
            contractorIncluded: choice("contractorIncluded", i),
            until: get("groupUntil", i) || undefined,
        }));
    }
    if (data.has("office")) {
        out.arrangements = data.getAll("office").map((_, i) => ({
            location: get("office", i),
            days: get("days", i) ? Number(get("days", i)) : undefined,
            travel: get("travel", i) ? Number(get("travel", i)) : undefined,
            until: get("officeUntil", i) || undefined,
        }));
    }
    if (data.has("questionFact")) {
        out.questionnaire = data.getAll("questionFact").map((_, i) => ({
            fact: get("questionFact", i) as QuestionnaireFact,
            scope: get("questionScope", i),
            prompt: get("questionPrompt", i) || undefined,
            answer: get("questionAnswer", i),
            until: get("questionUntil", i) || undefined,
        }));
    }
    const enabled = Object.keys(disclosures).filter((k) => get(k));
    if (enabled.length) {
        out.disclosures = Object.fromEntries(enabled.map((k) => [k, get(k)]));
    }
    if (get("letter")) {
        out.letter = get("letter") as Details["letter"];
    }
    if (get("additional") === "yes") {
        out.additional = true;
    }
    return out;
}

function Choice({ name, label, value }: { name: string; label: string; value?: string | undefined }) {
    return (
        <label>
            {label}
            <select
                name={name}
                defaultValue={value}
            >
                <option value="">Ask each time</option>
                <option>Yes</option>
                <option>No</option>
            </select>
        </label>
    );
}

export function CountryFields({ row }: { row: Partial<Eligibility> }) {
    return (
        <>
            <Choice
                name="authorized"
                label="Authorized to work"
                value={row.authorized}
            />
            <Choice
                name="sponsorshipNow"
                label="Needs sponsorship now"
                value={row.sponsorshipNow}
            />
            <Choice
                name="sponsorshipLater"
                label="Needs future sponsorship"
                value={row.sponsorshipLater}
            />
            <Choice
                name="sponsorship"
                label="Combined answer only (optional)"
                value={row.sponsorship}
            />
            <label>
                Limit to employer (optional)
                <input
                    name="restriction"
                    defaultValue={row.employer}
                    maxLength={contactLimit}
                />
            </label>
            <label>
                Valid through
                <input
                    name="expires"
                    type="date"
                    defaultValue={row.until}
                />
            </label>
            <label>
                Reuse in this country
                <select
                    name="reuseCountry"
                    defaultValue={row.auto ? "yes" : "no"}
                >
                    <option value="no">Remind me</option>
                    <option value="yes">Fill automatically</option>
                </select>
            </label>
        </>
    );
}

function Rules<T extends { until?: string | undefined }>({
    name,
    rows = [],
    children,
    hint,
}: {
    name: string;
    rows?: T[] | undefined;
    hint: string;
    children(row: Partial<T>): React.ReactNode;
}) {
    const [keys, set] = useState(() => rows.map((_, i) => i));
    return (
        <fieldset className="ap-fields">
            <legend>{name}</legend>
            <small>{hint}</small>
            {keys.map((id, i) => (
                <div
                    key={id}
                    className="ap-country"
                >
                    {rows[id]?.until && Date.now() > new Date(rows[id].until + "T23:59:59.999").getTime() && (
                        <strong>Expired · Review before reusing</strong>
                    )}
                    {children(rows[id] ?? {})}
                    <button
                        type="button"
                        onClick={() => void set(keys.filter((k) => k !== id))}
                    >
                        Remove {name.toLowerCase()} {i + 1}
                    </button>
                </div>
            ))}
            <button
                type="button"
                disabled={keys.length >= 50}
                onClick={() => void set([...keys, Math.max(rows.length, (keys.at(-1) ?? -1) + 1)])}
            >
                Add {name.toLowerCase()}
            </button>
        </fieldset>
    );
}

function QuestionnaireAnswers({ items }: { items: NonNullable<Details["questionnaire"]> }) {
    const [removed, setRemoved] = useState<number[]>([]);
    return (
        <fieldset className="ap-fields">
            <legend>Workday questionnaire</legend>
            <small>
                Only matching facts within the shown scope can be reused. Clear an answer by removing it and saving.
            </small>
            {items.map(
                ({ fact, scope, answer, until, prompt }, index) =>
                    !removed.includes(index) && (
                        <div
                            key={index}
                            className="ap-country"
                        >
                            <input
                                type="hidden"
                                name="questionFact"
                                value={fact}
                            />
                            <input
                                type="hidden"
                                name="questionScope"
                                value={scope}
                            />
                            <input
                                type="hidden"
                                name="questionPrompt"
                                value={prompt ?? ""}
                            />
                            <label>
                                {questionnaireFacts[fact]} ·{" "}
                                {fact === "modules"
                                    ? scope.split(" · ").slice(0, -1).join(" · ") + " (this job)"
                                    : scope}
                                <textarea
                                    name="questionAnswer"
                                    required
                                    maxLength={1000}
                                    defaultValue={answer}
                                />
                            </label>
                            <label>
                                Valid through
                                <input
                                    name="questionUntil"
                                    type="date"
                                    defaultValue={until}
                                />
                            </label>
                            <button
                                type="button"
                                onClick={() => void setRemoved([...removed, index])}
                            >
                                Remove answer
                            </button>
                        </div>
                    ),
            )}
        </fieldset>
    );
}

export function ContactFields({ details, disabled }: { details: Details; disabled: boolean }) {
    return (
        <>
            <strong className="ap-title">Application profile</strong>
            {groups.map(([group, keys]) => (
                <fieldset
                    key={group}
                    className="ap-fields"
                >
                    <legend>{group}</legend>
                    {keys.map((k) => (
                        <label key={k}>
                            {applicationFields[k]}
                            <input
                                name={k}
                                defaultValue={details[k]}
                                disabled={disabled}
                                maxLength={contactLimit}
                                placeholder={hints[k]}
                            />
                        </label>
                    ))}
                </fieldset>
            ))}
            <fieldset
                disabled={disabled}
                className="ap-rules"
            >
                <legend>Automatic answers</legend>
                <small>
                    With automatic reuse on, matching rules fill empty fields. Values stay on this device until filled.
                    Remove a rule to stop using it.
                </small>
                <Rules
                    name="Country"
                    rows={details.eligibility}
                    hint="Work authorization. Use a country name or two-letter code. A combined answer never implies separate answers. Conflicts pause reuse."
                >
                    {(row) => (
                        <>
                            <label>
                                Country or territory
                                <input
                                    name="countryName"
                                    required
                                    maxLength={100}
                                    defaultValue={row.country}
                                />
                            </label>
                            <CountryFields row={row} />
                        </>
                    )}
                </Rules>
                <Rules
                    name="Compensation"
                    rows={details.compensation}
                    hint="Full amounts only. CTC defaults to annual. Expected pay requires an exact role title including level. No conversions."
                >
                    {(row) => (
                        <>
                            <label>
                                Country
                                <input
                                    required
                                    name="payCountry"
                                    maxLength={100}
                                    defaultValue={row.country}
                                />
                            </label>
                            <label>
                                Pay type
                                <select
                                    name="payKind"
                                    defaultValue={row.kind}
                                >
                                    {payKinds.map((k) => (
                                        <option key={k}>{k}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Currency
                                <input
                                    name="currency"
                                    required
                                    pattern="[a-zA-Z]{3}"
                                    placeholder="USD"
                                    defaultValue={row.currency}
                                />
                            </label>
                            <label>
                                Period
                                <select
                                    name="payPeriod"
                                    defaultValue={row.period}
                                >
                                    <option>annual</option>
                                    <option>monthly</option>
                                    <option>hourly</option>
                                </select>
                            </label>
                            <label>
                                Amount
                                <input
                                    name="amount"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    required
                                    defaultValue={row.amount}
                                />
                            </label>
                            <label>
                                Role for expected pay
                                <input
                                    name="payRole"
                                    maxLength={contactLimit}
                                    defaultValue={row.role}
                                />
                            </label>
                            <label>
                                Valid through
                                <input
                                    name="payUntil"
                                    type="date"
                                    required
                                    defaultValue={row.until}
                                />
                            </label>
                        </>
                    )}
                </Rules>
                <Rules
                    name="Employer"
                    rows={details.employment}
                    hint="Use exact employer names and list group members explicitly. Employee and contractor questions are separate."
                >
                    {(row) => (
                        <>
                            <label>
                                Company or group
                                <input
                                    name="groupName"
                                    required
                                    maxLength={100}
                                    defaultValue={row.company}
                                />
                            </label>
                            <label>
                                Other names, comma separated
                                <input
                                    name="aliases"
                                    maxLength={contactLimit}
                                    defaultValue={row.aliases}
                                />
                            </label>
                            <Choice
                                name="current"
                                label="Currently employed"
                                value={row.current}
                            />
                            <label>
                                Current agency
                                <input
                                    name="agency"
                                    maxLength={contactLimit}
                                    defaultValue={row.agency}
                                />
                            </label>
                            <Choice
                                name="previous"
                                label="Previously employed"
                                value={row.previous}
                            />
                            <Choice
                                name="contractorIncluded"
                                label="Ever employed or contracted"
                                value={row.contractorIncluded}
                            />
                            <label>
                                Valid through
                                <input
                                    name="groupUntil"
                                    type="date"
                                    defaultValue={row.until}
                                />
                            </label>
                        </>
                    )}
                </Rules>
                {!!details.questionnaire?.length && <QuestionnaireAnswers items={details.questionnaire} />}
                <Rules
                    name="Work arrangement"
                    rows={details.arrangements}
                    hint="Use the location shown on the posting. Set one or both limits. Blank means ask each time."
                >
                    {(row) => (
                        <>
                            <label>
                                Job location
                                <input
                                    name="office"
                                    required
                                    maxLength={100}
                                    defaultValue={row.location}
                                />
                            </label>
                            <label>
                                Maximum office days per week
                                <input
                                    name="days"
                                    type="number"
                                    min={0}
                                    max={7}
                                    defaultValue={row.days}
                                />
                            </label>
                            <label>
                                Maximum travel (%)
                                <input
                                    name="travel"
                                    type="number"
                                    min={0}
                                    max={100}
                                    defaultValue={row.travel}
                                />
                            </label>
                            <label>
                                Valid through
                                <input
                                    name="officeUntil"
                                    type="date"
                                    defaultValue={row.until}
                                />
                            </label>
                        </>
                    )}
                </Rules>
                <fieldset className="ap-fields">
                    <legend>Voluntary disclosures</legend>
                    <small>
                        Enter the exact response to automatically share on supported forms. Leave blank to skip. These
                        answers are never inferred.
                    </small>
                    {Object.entries(disclosures).map(([k, label]) => (
                        <label key={k}>
                            {label}
                            <input
                                name={k}
                                maxLength={contactLimit}
                                placeholder="Skip"
                                defaultValue={details.disclosures?.[k as keyof typeof disclosures]}
                            />
                        </label>
                    ))}
                </fieldset>
                <fieldset className="ap-fields">
                    <legend>Sol writing</legend>
                    <label>
                        Cover letter
                        <select
                            name="letter"
                            defaultValue={details.letter ?? ""}
                        >
                            <option value="">Use application settings</option>
                            <option value="skip">Skip</option>
                            <option value="preview">Draft for review</option>
                            <option value="attach">Fill text or attach PDF</option>
                        </select>
                    </label>
                    <label>
                        Additional information
                        <select
                            name="additional"
                            defaultValue={details.additional ? "yes" : "no"}
                        >
                            <option value="no">Skip</option>
                            <option value="yes">Draft and fill with evidence</option>
                        </select>
                    </label>
                    <small>
                        By default, automatic applications and the PDF shortcut include a requested cover letter. Sol
                        uses the selected job and confirmed experience. Sites may save text and files immediately.
                    </small>
                </fieldset>
            </fieldset>
        </>
    );
}
