# Application flow audit - 2026-12-18

## Summary

Get Hired reached manual review without a start click on a controlled two-step application. The initial audit found two omissions in required work and one layout defect. All three were addressed and checked in the isolated build. No application was submitted.

## Scope and method

Inspected the current Get Hired desktop worktree on macOS. Read public jobs and forms in a fresh browser session. Replayed their structure and control visibility in an isolated Electron profile with fictional contact details, local model responses and intercepted site requests. The public pages received no applicant data. The replay excluded site scripts, frames and third-party challenges. Used the [automatic application workflow](../../README.md#L174) and [status guidance](../../README.md#L199) as the contract.

## Initial findings

### AUDIT-001 - Required acknowledgements disappear from review

- **Class** `defect`
- **Severity and confidence** P2, high confidence.
- **Evidence** On the [Ashby application](https://jobs.ashbyhq.com/openai/d22b6934-3bdc-459f-b801-87195d79be8a/application), two required acknowledgements had transparent checkboxes and visible labels. Neither appeared in the scan. [Visibility](../../apps/desktop/src/main/controls/runtime.ts#L27) excludes transparent inputs. [Control inspection](../../apps/desktop/src/main/controls/describe.ts#L66) makes an exception for radios only. Making the local checkboxes opaque restored the arbitration item. The other [question title](../../apps/desktop/src/main/controls/labels.ts#L115) had 625 characters and exceeded the [500-character limit](../../apps/desktop/src/main/controls/describe.ts#L136).
- **Decision boundary** Only the applicant can acknowledge a declaration. The assistant should still identify outstanding work.
- **Behavior and impact** The list showed six remaining required items and omitted both declarations. Users must search the original page to discover them.
- **Remediation** Report visible, required acknowledgement groups as site-only tasks. Use a short display label and preserve the original context on the site. Verify both appear, remain unchecked and drop out individually after a manual change. Keep hidden templates and Yes/No backing controls excluded.

### AUDIT-002 - An empty required upload still allows a ready message

- **Class** `defect`
- **Severity and confidence** P2, high confidence.
- **Evidence** Reach step two in the [numbered fixture](../../scripts/testing/fixture.cjs#L65). Add a visible required PDF input labelled Academic transcript. [File inspection](../../apps/desktop/src/main/controls/files.ts#L66) handles a limited set of document types. [The scanner](../../apps/desktop/src/main/controls.ts#L125) skips further checks. The [final flag](../../apps/desktop/src/main/controls/step.ts#L235) identifies a submit action and [the summary](../../packages-ui/workspace/src/application/step-summary.tsx#L87) treats an empty review list as ready.
- **Decision boundary** Unknown document slots require manual attachment. No resume or cover letter should be substituted.
- **Behavior and impact** With a blank optional URL the panel reported only optional work. Removing the URL produced “2 / 2 complete” and “Ready for review” while the transcript still matched `:invalid` and the scan returned zero pending fields.
- **Remediation** Surface unsupported required uploads as site-only tasks. Suppress readiness while a visible required control remains invalid. Verify the transcript stays empty, the panel names it and a valid manual attachment clears the blocker without changing either generated PDF.

### AUDIT-003 - The first requested answer is buried under preferences

- **Class** `defect`
- **Severity and confidence** P3, high confidence in the layout when the country editor is present.
- **Evidence** At 1024 × 700, the [GitLab form](https://job-boards.greenhouse.io/gitlab/jobs/8689243002) prompted for residence. The first visible controls were for work authorization. [The form](../../packages-ui/workspace/src/application/form.tsx#L80) renders the [entire country editor](../../packages-ui/workspace/src/application/work-authorization.tsx#L85) before the [review list](../../packages-ui/workspace/src/application/form.tsx#L58). Scroll content measured 3,820 CSS pixels in a 452-pixel viewport. With no country suggestion the content measured 3,005 pixels and the requested label appeared in the first viewport.
- **Decision boundary** Saved rules remain editable. The mock supplied a country for layout testing, so these results say nothing about production country inference.
- **Behavior and impact** Users have to scroll past unrelated controls to find the field named by the assistant.
- **Remediation** Put the current question and its action immediately under status. Collapse rule editing and optional questions. At the same window size verify the first answer is visible and keyboard accessible with and without a country suggestion.

## Decision notes

### DECISION-001 - Skip clearly optional fields on intermediate steps

The [step gate](../../apps/desktop/src/main/controls/step.ts#L104) requires an empty field list and [checks empty controls](../../apps/desktop/src/main/controls/step.ts#L184). In the numbered fixture, a blank optional portfolio URL left a valid form on step one with no next action in the scan. A manual Next reached step two. Consider allowing a blank, explicitly optional portfolio field through the gate when the user has no saved answer or draft. Preserve all navigation, error, consent and submission checks. Leave ambiguous requirements for review.

## Hardening opportunities

### HARDENING-001 - Name the failed field and offer a direct route to it

A location lookup could not resolve in the offline Lever replay. A [generic batch warning](../../packages-ui/workspace/src/application/autofill.ts#L95) displaced the [next required field](../../packages-ui/workspace/src/application/step-summary.tsx#L106). Retain the unverified field label and let the user focus its live control. Continue independent safe work. Verify against a rejected suggestion and an accepted suggestion before concluding anything about the live lookup.

## Initial verification record

| Journey | Observed in the desktop replay | Manual boundary |
| --- | --- | --- |
| [Peak on Lever](https://jobs.lever.co/peakgames/5769bf33-6037-4c48-bdbe-a6ac9767dbb4) | Opened the form, filled name, email, phone and company, selected the resume PDF. | University and privacy policy remained. No separate cover letter slot. |
| GitLab on Greenhouse | Detected the inline form, filled first and last name, email and phone, selected both PDF files. | Five required questions remained, including residence, employment agreements and sponsorship. |
| OpenAI on Ashby | Opened the application, filled email and phone, selected the resume PDF. | Legal name, location, availability and eligibility remained. Two declarations were missing from the list. |
| [PayPal on Workday](https://paypal.wd1.myworkdayjobs.com/en-US/jobs/job/Software-Engineer--Backend-Python_R0139314) | Followed Apply and Apply Manually to Create Account. Account inputs remained empty. | Authentication required. No account creation or testing beyond that screen. |
| Local numbered form | Automatic start, city, two PDFs and Next reached step two. History remained Applying. | Stopped at manual review. |
| Local dynamic form | Confirmed a fictional salary in the panel. The page received it and the panel then identified a visible required terms checkbox. | Left the checkbox unchecked. |

No live model quality, server upload receipts, authenticated Workday flow, CAPTCHA handling or submission was tested. Local file selection does not establish server acceptance. The first run preceded the implementation.

## Verification after implementation

- The [site-only acknowledgement check](../../apps/desktop/src/main/controls.ts#L133) exposed both required declarations in the Ashby replay. The panel showed eight outstanding required items. Show on site centered the arbitration label and no checkboxes were selected. A request for a removed control was rejected.
- With a required transcript missing, the [manual file task](../../apps/desktop/src/main/controls/files.ts#L16) remained after the test declaration was removed. The ready message returned only after a separate local file was supplied. Neither generated PDF changed.
- At the same window size the GitLab panel measured 1,227 CSS pixels in a 528-pixel viewport. The first residence field and its action were visible without scrolling. Both PDFs were selected. The offline menu had no live results and the field was flagged for verification. The [required list](../../packages-ui/workspace/src/application/form.tsx#L219) precedes optional fields and [country settings](../../packages-ui/workspace/src/application/form.tsx#L262).
- Peak received fictional LinkedIn and GitHub links in the local replay. University and privacy policy remained required. The PayPal replay stopped at account creation with both password fields and all other account controls untouched. A separate guest fixture filled the stored city and asked for the missing email.
- The local numbered application skipped the empty portfolio URL, retained both PDFs and stopped on step two. Three edited required answers, including a fictional salary, were applied together after explicit confirmation. The tracker stayed at Applying. No submission was attempted.

## Suggested remediation order

1. `AUDIT-001` - Restore the two missing site tasks seen on a public form.
2. `AUDIT-002` - Prevent false completion on other required documents.
3. `AUDIT-003` - Bring the next action into view.

## Follow-up checklist

- [x] `AUDIT-001` - Both required declarations appear without being activated.
- [x] `AUDIT-002` - An empty required transcript blocks readiness.
- [x] `AUDIT-003` - The first requested answer is visible above preferences.

## Live application follow-up

Retested the macOS development build with a real applicant profile and live model requests. The usage log recorded successful Luna flow and field decisions and Sol analysis and drafting. This follow-up used the employer sites directly. Sites may retain drafts and attachments. No job application was submitted.

### AUDIT-004 - Workday hides the account assistant and delays preparation

- **Class** Defect, P2, high confidence.
- **Evidence and impact** The [TransUnion posting](https://transunion.wd5.myworkdayjobs.com/en-US/TransUnion/job/Chicago-Illinois/Senior-Software-Engineer_19042113) reached step 1 of 7 through Apply and Apply Manually. The page contained two empty password fields. Only a toolbar toggle exposed registration, and no report existed at the account gate.
- **Remediation** Start [shared preparation](../../apps/desktop/src/main/application/navigation.ts#L146) on the verified posting. Preserve [same-job context](../../apps/desktop/src/main/application/inspection.ts#L63) and open the [account panel](../../packages-ui/workspace/src/application/panel.tsx#L52). The [registration shortcut](../../packages-ui/workspace/src/accounts.tsx#L373) needs an explicit choice.
- **Verification** The panel displayed the role and preparation status. A report was saved. A single action saved encrypted credentials locally and filled the three inputs. A reload allowed reuse without a second account. Consent remained unchecked. Registration, verification and steps 2–7 were outside this run.

### AUDIT-005 - Profile facts and saved choices require re-entry

- **Class** Defect, P2, high confidence.
- **Evidence and impact** The [Mercury posting](https://job-boards.greenhouse.io/mercury/jobs/5803347004) showed six required answers left after both PDFs appeared. A full name, preferred name and domestic phone were available. The country was ambiguous for a remote job. The short motivation question was classified as ask. A saved combined sponsorship answer still required typing.
- **Remediation** Check [name order and dialing format](../../packages-career/application/src/suggestions.ts#L200). Use [field instructions for classification](../../packages-agent/assistant/src/application/decisions.ts#L120) and [drafting](../../packages-agent/assistant/src/service.ts#L179). Offer [local, explicit choices](../../packages-ui/workspace/src/application/review.ts#L104) for sponsorship and planned location.
- **Verification** The next live run left two decisions. Selecting the country-specific reminder and current city, then confirming both in one batch, reached nine of nine required items. Both PDF names, phone selection, location, links and a response under the requested word limit were present. The one-page resume had four dated entries in Experience. The submit button remained untouched.

### AUDIT-006 - Status lags behind the live application

- **Class** Defect, P3, high confidence.
- **Evidence and impact** The panel still advertised a missing resume while the site displayed both PDFs. After a manual correction it showed a previous pause alongside a complete count.
- **Remediation and verification** Suppress [stale totals](../../packages-ui/workspace/src/application/step-summary.tsx#L188) during writes. Prefer a [fresh complete final scan](../../packages-ui/workspace/src/application/step-summary.tsx#L106) over an old pause. The live retest showed the current action during writes and Ready for review afterward.

### Live follow-up checklist

- [x] AUDIT-004 verified through the account gate. No registration or consent action.
- [x] AUDIT-005 verified on a live single-page application.
- [x] AUDIT-006 verified during generation and final review.
- [x] Standard validation passed, including 89 tests and the desktop build.
- [ ] Verify authenticated Workday steps after the applicant completes registration.
