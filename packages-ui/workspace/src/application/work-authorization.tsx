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

type AuthorizationProps = Pick<FormProps, "saveDetails" | "setAutofilling" | "run"> &
    Pick<ReturnType<typeof useAutofill>, "report" | "warn"> & {
        country: string;
        details: Details;
        job: Materials;
        questions: FieldReview["questions"];
        edits: FormProps["draft"]["edits"];
        reuse: boolean;
    };
export function WorkAuthorization({
    country,
    details,
    job,
    questions,
    edits,
    reuse,
    saveDetails,
    setAutofilling,
    run,
    report,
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
        setAutofilling(true);
        try {
            if (!(await saveDetails(data))) {
                return void warn("Could not save. Check My details.");
            }
            warn("");
            const countryValues = group.flatMap(({ field }) => {
                const value = profileSuggestion(field, data, job)?.value;
                return value && reuse ? [{ id: field.id, profile: true as const, value }] : [];
            });
            if (countryValues.length) {
                await run({ action: "batch", jobId: job.id, values: countryValues });
            } else {
                report("Country preferences saved. Check remaining questions.");
            }
        } finally {
            setAutofilling(false);
        }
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
                type="submit"
                size="small"
            >
                {row ? "Update country preferences" : "Save country preferences"}
            </SudoButton>
        </form>
    );
}
