/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Work Authorization
 */

import { CountryFields, applicationDetails } from "@get-hired/ui-career/contacts";
import { countryRecord, profileSuggestion, sponsorship, type Materials } from "@get-hired/career-application";
import type { Details } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import type { FormProps } from "./state.ts";
import type { useAutofill } from "./use-autofill.ts";
import type { FieldReview } from "./review.ts";

type AuthorizationProps = Pick<ReturnType<typeof useAutofill>, "warn" | "saveCountry"> & {
    country: string;
    details: Details;
    job: Materials;
    questions: FieldReview["questions"];
    edits: FormProps["draft"]["edits"];
    reuse: boolean;
    busy: boolean;
};
export function WorkAuthorization({
    country,
    details,
    job,
    questions,
    edits,
    reuse,
    saveCountry,
    busy,
    warn,
}: AuthorizationProps) {
    const { row, issue: countryIssue } = countryRecord(details, country, job.employer);
    const group = questions.filter((p) => p.rule?.country === country && edits[p.field.id] === undefined);
    if (!group.length) {
        return null;
    }

    async function save(form: HTMLFormElement) {
        const next = applicationDetails(form).eligibility?.[0];
        if (!next || sponsorship(next).conflict) {
            return void warn("Check the combined sponsorship answer against the two time periods.");
        }
        const data = {
            ...details,
            eligibility: [...(details.eligibility ?? []).filter((item) => item !== row), next],
        };
        const updated = countryRecord(data, country, job.employer);
        if (updated.issue || updated.row !== next) {
            return void warn("Check employer, expiry and conflicting rules in My details.");
        }
        const values = group.flatMap(({ field }) => {
            const value = profileSuggestion(field, data, job)?.value;
            return value && reuse ? [{ id: field.id, profile: true as const, value }] : [];
        });
        await saveCountry(data, values);
    }
    return (
        <form
            className="ga-card"
            key={country + JSON.stringify(row)}
            onSubmit={(event) => {
                event.preventDefault();
                void save(event.currentTarget).catch(reportError);
            }}
        >
            <strong>Work authorization · {country}</strong>
            <small>
                {job.employer} · {job.location} · {group.length} related {group.length === 1 ? "question" : "questions"}
            </small>
            {countryIssue && <p role="alert">{countryIssue} · Check My details.</p>}
            <small>
                Check the job country. Leave the combined answer blank if you answered both periods. Enable automatic
                filling to reuse across jobs.
            </small>
            <input
                type="hidden"
                name="countryName"
                value={country}
            />
            <CountryFields row={row ?? {}} />
            <SudoButton
                isDisabled={busy}
                type="submit"
                size="small"
            >
                {row ? "Update country preferences" : "Save country preferences"}
            </SudoButton>
        </form>
    );
}
