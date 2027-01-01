# Get Hired

Get Hired is a desktop browser for finding jobs on LinkedIn and following
application links to employer sites. Keep a local career profile and use your
own OpenAI key for optional resume extraction, job analysis, tailored resumes
and application autofill.
The assistant never submits applications.

## Run locally

Use Node.js from `.nvmrc` and pnpm 12.3.4 from the repository root.

```sh
nvm use
make install
make dev
```

Installation uses the frozen lockfile and downloads the Electron runtime.
`make dev` starts the Vite server on loopback and launches Electron. CSS
and eligible React components refresh in place, including workspace UI
packages. A preload rebuild reloads the window. A main-process rebuild
restarts Electron, including changes to its agent and storage dependencies.
Save unsent edits before changing these entry points. Stop the watcher
with Ctrl+C. Run `make help` for all targets.

Development uses a separate `Get Hired Development` directory and browser
session. The packaged application keeps the original `Get Hired` directory
and `persist:applications` partition. Close the old app before switching.
An empty development profile is expected. No profile or credential is
copied between the two directories. System key stores can request approval
again when the application signature changes.

## Website

The [Get Hired homepage](https://get-hired.withthis.app) lives in
`apps/website`. Astro renders the React page at build time. GridUI supplies the
frame, responsive grids, controls, and motion. Tailwind utilities use GridUI
theme tokens for local styling. Load the theme, reset, component styles, and
utilities once through `src/website.css`. The hero owns the landscape and
flight animations. The site uses Lucide icons and the shared Get Hired wordmark.

After installation, run `make website` for the local preview at
`http://localhost:4321`. Run `make build-website` to produce static files in
`apps/website/dist`. The desktop build and packaging commands stay separate.

## About and updates

Open **Settings → About & updates** to see the installed version and build number. Release
builds check GitHub Releases at startup unless you turn off automatic
checks. Choose **Stable** for public releases or **Beta** to include
preview releases. Switching back waits for a newer stable version.
Select **Check for updates** to refresh manually.

The sidebar flags an available update. Review the notes, choose **Download
update** and check the progress in Settings. Finish or cancel queued and
running tasks, save your work on the site and confirm **Restart & install**.
The queue stops accepting work until restart. If installation fails, the
queue returns to its previous running or paused state.
Closing the app alone does not install a downloaded update. Development,
local packages and manual CI previews do not check the release feed.

Before installation and on first launch of a different packaged version,
the desktop checks database integrity and requires the current career and
operations schema versions. It stops before replacing a backup if a check
fails. The newest complete SQLite snapshot replaces the
previous one under `update-backups` in the production profile. It includes
career, operations, preferences and account databases when present. Protect
it like the original profile. Deleted records can remain in that snapshot
until the next successful backup. That rotation also removes unfinished
copies left by interrupted upgrades. Browser sessions and `openai.enc` remain
in place, outside the snapshot. If the check fails, close the app, keep
the original files and backup together, and check disk space and permissions
before retrying. If the schema is unsupported, keep the original data and use the matching app version.

## Brand

The [Get Hired wordmark](packages-ui/brand/src/wordmark.svg) spells
`get-hired.withthis.app` across three lines. Keep the hyphen, both dots and
the original proportions. The lettering uses paths and needs no installed font.
The sidebar uses this SVG directly. The desktop build places the same artwork
on a dark background and renders the window and Dock icon.

## Browser profile

The app uses one persistent profile for LinkedIn and external sites.
Pages and popups share a desktop User-Agent derived from the host platform
and bundled Chromium major version. Chromium supplies client hints, languages and time zone. Some identity
providers may still restrict sign-in from an embedded browser.

## Website accounts

Sign in directly on a trusted site or open **Sign in** or **Create account**
in the toolbar. Choose the email option on the website first if it offers a
choice of identity providers. For a recognized form, choose **Add account**,
check the exact site and email, then save the account locally. Registration
offers a password generator. Saving does not create a remote account.
On a Workday application, use the account button in the toolbar when sign-in blocks
the form. With a profile email and no matching password account, choose
**Generate password & fill** to save new credentials on this device and
fill the registration fields. Review the site and email first. The app
leaves communication consent and registration to you. For a saved account,
use the existing credentials instead.
Choose **Fill registration**, review the website's terms and submit the
registration yourself. Change a rejected password in **Settings → Accounts**.
Complete codes, verification, third-party login and unsupported forms directly
on the site. The assistant resumes when it recognizes the application.

**Fill sign-in** fills empty controls for your review. Automatic sign-in is
off by default. Enabling it can immediately submit a recognized login, even
with account details closed. It requires a focused app, the active HTTPS document
and a matching site. Only one account per site can be enabled. Get Hired
attempts it at most once per site per app session. It checks for a dedicated
sign-in button and a matching POST target, with a narrow exception for
Workday's unnamed JavaScript controls. Ambiguous forms, verification and
failed attempts require manual action. Get Hired never submits a registration
or job application. Site scripts can read filled values.

**Settings → Accounts** lists saved emails, sites, login methods, last use
and any recently observed site sign-in indicators. A visible sign-out link
suggests an active site session but doesn't identify the account. Editing
a password account requires a replacement password and resets automatic
sign-in. Removing an account leaves its website session intact. **Clear site
data** clears host cookies and origin storage for all accounts there and
pauses automatic sign-in for that host until restart. Reload open pages.
Parent-domain cookies, other identity providers and server-side sessions
may remain. Use the site's sign-out option to end the session.

`accounts.sqlite` contains local site and email metadata, preferences, last
fill times and credentials encrypted through Electron safeStorage. Secure
storage must be available to save or unlock accounts. Credentials are bound
to the HTTPS origin and, on recognized shared sites, a tenant path.
Rows with unknown login methods are excluded from account lists and sign-in.
Passwords are never read from remote pages or returned by the account list. Login
assistance runs separately from agent tools. It sends no credentials to AI.

## AI settings

Choose **Settings** in the sidebar to use your own OpenAI API key (BYOK).
Get Hired uses GPT-6.2 Sol through the Responses API for planning, matching,
evidence selection, writing and independent review. Saving a key does not contact OpenAI. Assistant
requests use your OpenAI account and may incur charges.

- Choose **Use until quit** to use a key in memory without accessing system
  key storage. **Clear session key** or quitting restores the previous saved
  state. A session key never replaces a saved key.
- Use **Save key** to save the first key and **Replace key** to change it.
  Keys from earlier builds remain usable. Any previous model selection is
  ignored and discarded on the next key replacement.
- **Remove key** clears the local key after confirmation.
  It does not revoke the key with OpenAI.
- The desktop main process encrypts the key using Electron
  [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)
  and writes `openai.enc` under Electron's `userData` directory. The settings
  bridge returns only the status. Job sites have no access to it.
- Opening Settings checks whether a key is saved. It does not unlock the key.
  With no saved key, local filling skips secure storage entirely. When AI
  needs a saved key, simultaneous tasks share an unlock attempt. If access
  fails, automatic requests stop trying until you choose **Retry** in Settings,
  replace the key or remove it. Saving requires secure storage.
  Career data and browser sessions are separate.

### AI usage

Open **Settings → AI usage** to see requests by feature and model for today,
the last 7 or 30 calendar days (local time), or all time. The default is 30 days.
Counts cover all keys used on this device since tracking began. Ranking and
generation count separately. Average time measures request duration by model
and feature, including failed attempts. Local matches make no API request.

The main process writes the agent, task ID, request time, duration, model, endpoint, feature,
result, HTTP status, reported token counts and estimated USD cost to
`operations.sqlite` in Electron's `userData` directory. It stores no key,
prompt, response text or contact details in that database. Removing a key
leaves usage history intact. A recording failure does not block the assistant.

Estimates use [standard short-context prices](https://developers.openai.com/api/docs/pricing)
at recording time, including default 30-minute cache writes.
Cached reads and writes are included in input and
reasoning is included in output. Requests without usable token counts still
count toward requests. Check your OpenAI account for actual charges.

## Application assistant

Open a supported application in the active browser tab. Get Hired checks
the form and, in Apply mode, starts work when it can verify the job. The small indicator
above the site shows progress and the remaining questions. It runs in a
separate desktop view, so the site keeps its full width. Application
dialogs take priority over the posting behind them.

- Expand **4 left** or another remaining count to see all required and
  unverified questions in page order. Enter one or several answers and
  choose **Save & fill** or **Fill answers**. On Workday, expanding the
  list can briefly open eligible menus to read their choices. No option
  is selected until you fill it. Use **↗** to find a field on the site.
  Files, sensitive questions and uncertain writes stay on the site or
  in application details. File inputs are never clicked or focused.
- Check the scope beside an answer before filling. **Across jobs**,
  **This company** and **This job** show where it can be reused.
  **Remember** saves a missing profile detail. Clear the checkbox to
  use an answer once. **Set as default** for application sources starts
  unchecked. Saving requires a verified write. To change an existing
  answer, open **My details**. Turning off learning hides these options.
- Press Escape to minimize while checking the same page. Unsaved answers
  stay in the indicator for the current controls and clear when you leave the
  document. After filling, an active session checks the page again. It can
  continue to the next numbered step if permitted. Paused sessions stay paused.
- Choose **…** for application details, resume preview, draft review and
  manual controls. Closing details returns to the same page. Collapsing
  the indicator or closing details leaves autofill running.
- Expand the indicator for **Pause autofill**, or use **Pause** in details.
  Pause stops future writes. Retry checks the current page for failed or
  untouched work while retaining completed tasks and the field limit.
  A write without a clear result requires review on the site. The site may
  save answers and files immediately. Model requests can incur charges.
  Only you can submit the application.

Choose how Sol starts in **Career profile → Sol preferences**. The default
**Apply** mode can follow verified links for the same job on Workday,
Greenhouse, Lever and Ashby. Going back leaves the posting open.
Previously applied jobs, missing job context, embedded forms and
ambiguous links can require manual review.

Get Hired works from empty controls on the current step. It can fill contact
details while preparing a tailored resume for an empty PDF input. A
dedicated cover letter text area or PDF input can trigger a letter based
on the job, current resume, target instructions and confirmed experience. **Draft for review** keeps it off the site and pauses automatic navigation
until you approve it or continue manually. **Skip** leaves the letter to you. Sol interprets the
public label, instructions and format of each eligible control in any language.
The app requires a single matching empty control and checks authorization
and live identity again before delivery. Required questions take priority.
Additional information boxes follow their own setting.

A saved letter can be used after reload without a key on the same verified
job when the resume content, cited evidence, writing context, format, field
instructions and native character limit still match. The app checks the
fresh control and draft ID. Other new controls may require classification.

A selected PDF still needs an upload check on the site. A confirmed receipt
requires a positive signal from that file control. Lever confirms resume
parsing separately. File selection and parsing never indicate submission.

On a posting, open **Prepare resume** or **Resume ready** for the job,
measured page count, resume preview, requirements and work history.
On other sites, open **Assistant** and choose **Review form** or
**Job & resume** manually. **Applied** reflects a confirmation on the
page. Verify it on the site.

For a manual start, choose **Fill fields only** to fill fields without documents.
**Fill and attach PDFs** authorizes resume and cover letter handling for
one application without changing the saved settings. Letter review and
skip choices still apply.

Application details keep confirmed progress and questions visible during
background checks. Only a current scan can start the next action.
**Required first** puts required and unverified questions above **Optional**.
Use **Review questions** for a filtered list. Enter several answers and
choose **Confirm & fill** to apply edited required answers together.
Expand **Optional** for other questions or **Work authorization preferences**
to manage reusable answers. **Show on site** returns to the live field.
Unsent edits stay in memory for the same document and URL. A new document,
tab closure or restart can discard drafts. Complete acknowledgements and
unsupported attachments on the site. Review all answers and files before
submitting.

Both start options on a supported job posting can follow a
visible same-site link to that job's application. Workday's **Apply Manually**
link can lead directly to a guest form. A header sign-in button alone does
not require an account. Get Hired keeps the verified Workday job available across
the account screen. If login or verification blocks the form, complete
it on the site. The default mode waits for the document fields to appear. Autofill does not choose a login method or create accounts.

A selected job follows application and sign-in steps, including a new tab
opened from the job. Entering a new address starts a separate workflow.
Detection uses visible controls, headings and actions. When the main page
has no application, the assistant can use one visible, direct HTTPS iframe
for a same-origin application or a Workday, Greenhouse, Lever or Ashby form.
Check the displayed frame host. Nested frames, multiple candidates, redirects,
unrecognized controls and localized layouts can require manual entry.
When you open an application directly and the job description is missing,
the Application Agent can open a matching public overview in an isolated
background view. Your form stays open with its existing answers and files.
The agent uses a job-specific path on Lever and Workday. On Ashby and other
sites with separate job and application links, it also checks the visible
overview link and job heading. The public page must link back to the same
application. Tracking parameters are excluded from the lookup.
The reader does not use your signed-in session or follow redirects.
After checking the original form again, the agent continues under your
autofill settings. If it cannot verify the match, open the job description
or select the job manually.
Check the job selection before filling and choose another package if needed.

### Sol preferences

In **Career profile → Sol preferences**, choose **Autonomy** and save.

| Mode | What Sol can start in the active tab |
| --- | --- |
| Manual | Wait for you to request preparation, filling or document handling. |
| Prepare | Prepare materials for a recognized posting. Wait for you to start filling. |
| Apply | Open a verified application, prepare requested materials on demand, fill eligible fields, attach requested documents and advance eligible steps. Stop before submission. |

Choose **Resume length** and **Section order** for new documents.
**Let Sol choose for each job** is the default. **Fixed (Experience first)**
uses Experience, Projects, Education, Technical Skills and Certifications in
that order. Empty sections stay hidden. Sol still selects and orders entries
and bullets within sections. In **Resumes**, **Page limit** affects the open
draft. Choose **Use this template and paper by default** to save its design
for new resumes. Existing versions and job packages keep their own settings.

**Prepare jobs in background tabs** is off by default. Switching to Manual
clears this permission. Enabling it in Prepare or Apply allows
Get Hired to send detected job descriptions and confirmed evidence to OpenAI
on loaded tabs, even when another tab is active or application details are closed. Each new analysis can cost
up to 19 requests including revisions and independent checks. Detection checks the visible title and description on
supported layouts on LinkedIn, Indeed, Greenhouse, Workday, Lever, Ashby and
SmartRecruiters. It waits for a stable posting. The reader can combine
visible overview, responsibilities and qualifications sections beside a
form. The automatic
reader excludes contact fields, field values and unrelated page text. Detection
is heuristic. Check the job and use manual analysis for other layouts. The
toolbar indicates preparation, readiness or a need for review. Progress updates
read only the jobs referenced by observed tabs or recent tasks. The application
picker still lists every saved job.

The app stores the site host, job text with basic phone and email masking,
resume selection, evidence and drafted answers in `career.sqlite`. Reopening
the same description on that host reuses the saved result. Changes to cited
facts, roles or skills expire affected materials. An empty match is retried
after a profile change. Unrelated updates keep the current documents.
Profile changes clear ordinary generated answers. **Delete job materials**
removes the posting, its letters and writing preferences learned from it.
Saved resumes remain available in Resumes.

### Applications

Use **Save job** in the assistant or **Add application** in the sidebar's
**Applications** screen. Browsing or preparing a job alone creates no tracker
entry. Starting autofill on a recognized form creates an **Applying** record
or continues the existing attempt. Recognized form steps appear in its
timeline. Submit the form yourself. When the site shows a recognized success
page for that attempt on the same origin and frame host, the tracker marks it
**Applied**. Check the site first and use **Mark applied** or change the
status manually if the assistant cannot verify the result.

The tracker saves a platform or query identifier when available. Otherwise,
it uses a recognized job path so `/jobs/123`, `/jobs/123/apply` and
`/jobs/123/application` all reopen the same application. For jobs without
either identifier, a stable job link can still match a saved record.
A different known job identifier or a different exact match takes
precedence over a pending attempt in the same tab.
Choose **View application** to review it. Choose
**Apply again** on a form to create another attempt for a previously
submitted or closed application. Similar employer, title, location and
description matches are hints only. Missing identifiers, redirects and
different job boards can prevent a match. Only supported identifier query
parameters are retained in tracker links.

- **List** lets you search by role, company, location, notes, resume or link,
  and filter by status and date. The date filter uses submission time when
  available and creation time otherwise.
- **Board** groups applications by status. Change the status on a card or
  open its details to update notes, set a follow-up date and review the
  timeline. Interview, offer, rejection and withdrawal are manual updates.
  The sidebar count and follow-up filter include today and overdue dates
  in local time. Clear or change the date when done. Reminders are in-app.
- **Insights** compares submitted attempts and recorded interview and offer
  milestones, including those reached before later status changes. Rates
  divide each milestone count by submissions in the current selection.
  A manual interview, offer or rejection also records a submission when
  missing. Set a resume version label for manually tracked attempts.

Snapshots in `career.sqlite` retain the captured job text, available analysis,
the PDF attached by autofill, and supported Sol drafts and last observed
answers. Unreadable answer history stays on disk and is marked unavailable.
Other details remain accessible. The site can change or discard a value or
attachment. Edits made immediately before navigating away can be missed. Check the actual
submission yourself. Protected fields are excluded from tracked answers.
Use **Add submitted PDF** to save a local copy of a manually attached resume.
The app does not read files chosen on an employer site. Review the local preview
and choose **Save PDF to this application** to confirm the snapshot. A submitted PDF cannot be replaced.

These records are local and have no extra database encryption. They survive
profile revisions and **Delete job materials**. Delete an application from
its details to remove that attempt, its events and snapshot. The other
attempts and saved career materials remain available. Existing prepared
materials do not establish a submission history.

### Background tasks

Open **Background tasks** in the sidebar to see running and queued work,
recent results and request counts. The tab icons indicate waiting, running,
completed or failed preparation. A restored tab waits until you open it.
The reader samples authorized tabs independently, skips sign-in
popup stacks and requires two matching observations before enqueuing a job.
It considers up to three distinct postings per page navigation.

With background preparation enabled, a captured job can finish after you change screens or close its tab.
The same host and normalized job text share a single preparation per profile
revision. Identical questions on the same job also share work. Form edits
and field matching remain bound to the visible page. Page changes stop them.
Use **Cancel** to stop a task. **Pause queue** stops new tasks from starting
and lets running tasks finish. **Resume queue** continues pending work.

In **Settings → Background tasks**, choose 1–8 concurrent AI tasks. The
default is three. With multiple slots, one stays available for foreground
requests. Selecting a tab promotes its queued preparation. Form edits run
locally without waiting for an AI slot. An OpenAI rate limit delays new
requests across agents. The app honors Retry-After when available and
otherwise increases the delay on repeated limits.

The task limit, pause state and recent task metadata live in
`operations.sqlite`. The app does not store prompts, folder paths or field
values in task history. It keeps the job description in `career.sqlite` so
you can retry a failed, cancelled or interrupted preparation with the current
profile. Unfinished tasks appear as interrupted on restart and are not sent
again automatically. Use **Retry** for jobs. For other actions, reopen the
original screen to review the input and start again.

### Application profile

**My details** and **Career profile** share an application profile in the
local `contact_details` record. Only selected contact fields go on resumes.
The profile supports address, dialing country, phone device type, links, intended work location,
availability, application source and work preferences. Explicit values take
priority over a single current role and full years from overlapping work
periods. A recognized LinkedIn, Indeed or GitHub referrer or source parameter takes
priority over the default source. With learning on, the first detected channel
can stay with the prepared job across steps. Unknown channels use your default
or prompt you. Location search waits for a unique candidate and checks the
selection after the site updates.

For ordinary first and last name fields, a two-part full name can supply
both values when the first part matches the saved preferred first name
and neither component was saved separately. A US profile with a matching
domestic phone format can supply the missing Greenhouse dialing code.
**Use current city** offers the city and region for an intended work
location. Confirm the choice before filling that field.

### Automatic answers

In **My details → Automatic answers**, set only the answers you want to
reuse. Choose **Reuse only** or **Learn and reuse** in Sol preferences. These rules
are stored in the local details record without additional encryption.
Review profile matches in application details before submitting.

With automatic memory enabled, the first matching question can offer
**Save rule & fill** in application details. Check the scope and answer,
or choose **Answer once instead**. A new rule is saved only after the
site accepts the value. Existing, expired or conflicting rules need review
in **My details**. Pay rules default to a 90-day validity period that you
can change. For office days and travel, enter your maximum and preview
the Yes or No answer. Setting one limit leaves the other unchanged.

- **Country** stores work authorization and sponsorship now and later.
  Existing records start as reminders. The first matching application can
  ask about the country in one card. Check the country, enter the answers
  and choose **Fill automatically** to apply them here and to future matches.
  A combined question takes Yes if either period needs sponsorship and No
  only when both periods are No. A separately supplied combined answer
  never supplies an individual period. Conflicts and expired rules stop
  reuse. An exact employer restriction takes priority over a general rule.
  When a combined visa question leaves the country open, a posting that
  names several countries can show country-labelled saved answers. Pick
  the applicable one and confirm it for this application.
- **Compensation** matches the job country, currency, pay type and period.
  CTC defaults to an annual amount. Use full amounts and specify the exact
  role and level for expected pay. Expiration is required. The app does
  not exchange currencies or estimate compensation.
- **Employer** groups explicitly listed names and separates current work,
  previous employment and employment including contract work. A current
  agency applies only when currently employed. An optional agency follow-up
  marked "if applicable" stays blank without prompting if the rule says
  you do not currently work there.
- **Work arrangement** compares the stated number of office days or travel
  percentage with your limits for that exact posting location. Missing
  requirements or overlapping rules need review.
- **Voluntary disclosures** start blank. Enter an exact answer to share
  it with matching supported fields. Clear the answer to stop sharing.
  Consent, certifications and restrictive agreements stay manual.
- Under **Sol preferences**, choose **Skip**, **Draft for review** or
  **Fill text or attach PDF** for a requested letter. Delivery requires
  document access for the job. Review applies to the exact draft and target.
  **Optional answers** controls additional information boxes separately.

For a prepared job, Sol can check public eligibility, compensation,
employer and workplace questions in batches of eight. This sends the
question, nearby instructions, job title, employer, location and a posting
excerpt. Saved values and voluntary disclosure choices stay local. The app
requires at least 95% confidence in the applicable conditions and in the
employment country when needed. Ambiguous or unsupported countries require
review. An eligibility question naming one country can supply that country
for that question when the posting has no location. Conflicts still require
review. If the posting names several markets, Sol can check an unambiguous
city separately. For a low-confidence match, Sol can compare the question once
more against the meaning of one applicable rule without receiving the answer.
The desktop checks the current rule and field again before writing.

### Workday questionnaire

For supported Workday questionnaires the app reads each eligible menu on
the page and asks Sol to classify the public question, employer and nearby
instructions. Saved values and questionnaire menu choices stay local.
Choose an answer, review its category and scope and select **Save rule & fill**.
Only a verified write saves a rule. **Answer once instead** skips storage.
Review the answer, change its validity date or remove it under **My details →
Automatic answers → Workday questionnaire**.

- Highest completed degree can travel across employers. Language levels are
  separate for each language. Both default to one year.
- Primary residence uses the country explicitly named by the question.
  Employee or contractor history and current partner employment have
  separate rules for the employer and Workday host.
- Teaching campuses, preferred campus group and weekday availability
  require the same employer, host and location. Other teaching modules are
  limited to the posting. These and other time-sensitive answers default
  to 90 days.

A new phrasing requires a confident classification of the same fact within
scope. Tentative suggestions require explicit approval to save and can
only match the identical prompt and context at lower confidence. Each
menu must still contain one exact match. Expired rules, ambiguous options
and changed controls require review. Talent pool consent and virtualized
checkbox groups stay on the site.

For a supported Workday source menu, the assistant opens the list and checks
the channel locally first, including labels such as **Job advertisement -
LinkedIn**. Duplicate matches require review. If there is no exact match,
Sol can map public categories. The app checks the selected ID and label.
Autofill considers resume upload once per step. An upload that only shows
progress or loses its file input without a receipt needs site review.
**Selected** means the file is present in the form. **Confirmed** requires
an explicit site success message. Check uploads that have no receipt. Retry a
missing attachment from application details. If Sol selects no resume content,
review your profile and choose **Attach profile resume PDF** to use the
bounded starting selection. When no job is selected, automatic attachment
stops if that selection would leave out profile entries, confirmed
highlights or categorized skills.

Workday, Lever and Ashby application paths can recover the posting from
the current tab or a unique saved posting for the exact job route. Sol
reuses saved answers for the same job, profile revision, question, length
limit and writing context. Repeated previews and attachments reuse up to
12 recent PDFs in the same window when the rendered content matches.

The form summary counts detected controls on the current step, including occupied
ones. It tracks resume attachment separately from preparation and lists Sol
answers for the selected job. Filter remaining questions by required status,
questions you can answer here or controls that require the site. In the full
list, **Apply my answers** writes edited ordinary answers in order and stops
on failure.
A rejected or unverifiable choice needs review. The app cannot validate
server-side acceptance.

### Application preferences

With multiple fields left, **Needs your input** filters the list to
questions you can answer in application details, with required items first.
Before writing application answers, Sol decides which sources support each
question, how to search for equivalent wording and whether to remember a
future edit. It chooses across jobs, this employer, this job or skip, and
a review interval. Skip also prevents automatic correction proposals on
existing answers, including answers just reused on the site.
An explicit choice in details takes precedence within the allowed scopes.
Replacing an equivalent control in the same document, URL, frame, step and
job preserves the plan only when the control is unique. Identical controls
keep separate plans by ID. An ambiguous replacement cannot inherit either
plan. A write still requires a fresh control check.
**Match fields** uses the same interpretation contract for mappings,
history columns, confidence and retention. Sol describes the requested
fact, its conditions and alternative search terms. A fact keeps that
description alongside the actual question, original response, source
(site, panel or reviewed edit), scope, review date and revision. Without
an interpretation, a direct edit keeps the literal question. Unclassified
answers default to the job unless a known mapping provides a safer scope.

Automatic memory is on by default. When you edit an answer in application details,
**Remember this answer** shows the selected scope. Ordinary facts and
preferences can use **Across jobs** when the interpretation supports it. Recognized personal fields update
**My details**. Employer and workplace preferences use the company and
applicable location. Role-specific questions, application sources and
unclassified long-form answers stay with the job. If the required context
is missing, the assistant can use a narrower scope or leave the answer unsaved.
Choose **Use once** to skip saving a field. Generated drafts, credentials,
consents, signatures and voluntary disclosures are excluded from automatic
learning. A verified posting supplies company
and job context even before resume preparation. Company scope requires
a known employer. Check the employer and conditions before saving. **Save & fill** and **Apply
my answers** save each choice after the website retains the value. Review
the previous answer and confirm before replacing an existing memory.
A one-time answer may still appear in the application tracker.

For personal decisions such as office attendance, compensation, work
authorization and sponsorship, Sol can plan to remember a direct applicant
answer for this job or skip it. A plan alone never supplies an answer.
Sol sees the question, instructions and available choices. When you return,
it can request the original response using a temporary reference or leave
the question open. The desktop checks the posting, question, instructions,
choices, review interval and answer version. It cannot generate a new
response for these fields. **Confirm every time** answers remain manual.
To reuse a preference more broadly, set a rule in **Automatic answers**.

Exact matches ignore capitalization, spacing and trailing question marks.
The assistant looks for a job override, then the same normalized employer
name, then a shared answer. Group labels and qualifying instructions must
match. Questions about commuting, relocation, travel or work arrangements
also require the same recorded location for reuse outside one job. Without
a location these questions can only be remembered for the job. A change in
wording or conditions can result in a new question.

**Ask again** sets a limit of 30, 90 or 365 days, or no scheduled reminder.
Sol proposes the review interval. The fallback is 90 days.
An ISO date marked as a deadline goes stale when that date passes. Expiration prompts for
a current answer on the next relevant form. An expired or disputed match
blocks automatic reuse, including fallback to broader answers.

While the application is active, enabled learning also observes
committed edits in supported native text fields, dropdowns, radio groups
and single-choice button groups. A button click must come from the user
and the next scan must show that button as the sole selection. History
rows and unsupported widgets are excluded. An edit can fill a missing
contact detail. A different contact value leaves the original
in place. When you correct a reused answer on the site, the app proposes
the change on the original record, even if the question was reworded.
It keeps the previous answer and review interval until you confirm.
If the source has changed, was removed or required a unit conversion,
the edit is excluded from automatic learning.

Under **My details** or **Career profile**, open **Application preferences** to search saved
answers, filter by scope or **Needs review**, compare old and new answers, or edit
and remove memories. Confirming or editing an answer restarts its review
period. Select multiple answers to confirm them and set a new review
interval together. A conflict or stale selection cancels the entire update. Deleting prepared job materials removes job-only answers. Company
and shared memories remain independent of the job and resume evidence.

Automatic reuse is on by default. Sol can search saved questions by field
and keyword, inspect the scope of a match and request reuse using a temporary
reference specific to that field. The desktop resolves the answer locally.
A supported conditional text answer stays with the job. Its preceding
Yes/No question must match and the live radio group or dropdown must
still show Yes when the answer is written. Other conditions need review.

For different wording, Sol compares the requested fact, timeframe, polarity
and conditions. Only unconditional shared facts are eligible for general
search. For this job or employer the interpretation can also select one of
up to 20 eligible scoped records. The answering pass must independently
select a temporary reference. The desktop checks the context, normalized
qualifiers, original instructions and version. A personal decision also
requires the same job, employer, location, control and ordered choices.

**Match fields** considers shared candidates in one Sol request.
An approved match at or above 90% can fill automatically. From 60%
to below 90%, approved matches need confirmation. Multiple plausible matches
should stay unfilled. The app can convert whole calendar weeks to days and back when
the result is an exact integer. A converted suggestion never replaces the
original answer in a different unit. Business days and rounding require review.
Pending saves and edits require an explicit action. The desktop checks the
memory version and field again before an automatic write.
Dropdown suggestions require a unique matching option. A new commitment
or voluntary disclosure cannot be inferred from a similar answer.

Saved answers and fact metadata are stored in `application_facts` in
`career.sqlite` without extra encryption. Only save information you want
to keep in local profile backups. Memory search does not send saved answer
values to AI. Sol can request pages of up to 20 eligible redacted question
labels, public subjects, qualifiers and field-specific references. Eligible
matches may include scoped questions for this employer or job. Expired, disputed and confirmation-only answers are excluded.
Sol proposes alternate search terms for reworded questions. Local ranking
uses the label, subject and search terms, giving more weight to uncommon words.
An explicit search can reach any eligible shared question, even when it
shares no words with the new question. If ranking finds nothing, Sol can
inspect eligible labels in pages. Search offers a candidate for each
field before alternatives. A match can still be missed or misinterpreted.
**Match fields** can send up to 20 eligible shared question labels.
Check suggested matches before
submission. Classification can include group labels and short help text.
For supported source and work arrangement menus, Sol can map displayed
options to public categories. The saved choice stays local.

### Autofill

Open a supported posting to start. The assistant carries the detected job
into the form and reuses its resume and cached answers when possible.
**View resume** opens the preview and export controls. In manual mode,
check the selected job in application details and choose **Fill fields only**.

Automatic filling requires Apply mode and a verified job in the active
tab. Generic forms require a manual start. Sites may save answers and
files immediately. Model requests can incur charges.

- A PDF requires a single eligible empty input, a tracked job and a
  current resume version. Failed analysis never uploads a substitute.
- Only an automatic Apply session can continue after a two-second pause
  on a clearly numbered intermediate step with a single supported next
  button. Pending edits, invalid controls and unresolved required fields
  prevent navigation. Review, ambiguous and submit controls stay manual.

Choose **Memory** in **Sol preferences**. **Learn and reuse** is the default.
**Learn only** records eligible answers and writing edits without applying
previous memories. **Reuse only** lets Sol use eligible saved answers,
rules and writing preferences without learning new ones. **Off** disables
both and keeps existing records. You can still manage saved records
yourself. Application tracking and your career profile remain separate.

**Writing preferences** adds tone and emphasis to drafts. Keep personal
information out of this setting. Instructions cannot grant tool access.
The answer cache accounts for changes to these instructions and the field
character limit.

Autofill follows recognized steps in the same tab
on the same origin for this job, considering up to 100 fields per run.
Steps can omit the job identifier. A different known identifier ends the
run even if neither job has saved materials.
Moving between the main page and an embedded form or changing the frame
host pauses autofill. Check the destination before starting it again.
Pause autofill or choose **Pause** to stop future writes. Saving a country
preference can finish locally after you stop. Check any fields already filled.
Job and answer tasks already started can finish in Background tasks. If no job is
available, autofill uses your profile without job context.
You can also choose a saved job or paste a description in **Job & resume**.

The assistant skips pending edits. Each scan offers the operations that
can make progress, such as answering questions, adding history rows,
preparing and attaching a resume, or drafting and delivering a letter.
When multiple operations are available, Sol selects one. The desktop checks
its permissions and reads the page again after that operation. It handles
verified contact details, saved answers and explicit rules locally. Within
a question batch Sol can inspect remaining fields, retrieve evidence, apply
answers and decide which questions still require the applicant.
The assistant rechecks the page between menu choices and drafted answers.
If a control disappears before a write starts, the assistant can reconsider
its replacement once. Pausing during a batch leaves untouched controls eligible
when you resume. A write without confirmation needs review. On Greenhouse,
choosing **Enter manually** for a cover letter directs autofill to the visible
editor. Switching input methods does not send the same letter twice. The assistant
waits for a fresh check before advancing and never submits the application.

For a single, clearly identified application form on a supported board,
the desktop can confirm the fill step locally for a single operation. This requires
an editable contact field, a matching document observation and no sign-in,
step navigation, pending upload or error cues. The app rechecks the form
before starting. Once the contact field is filled, the same verified
step can continue while the remaining controls only shrink. Field matching, menu recovery and job preparation remain
available as needed.

Sol handles other form stages, including whether to open
the application, continue as a guest, advance an eligible numbered step
or stop for the applicant. Each decision can use one request with the platform,
job title or verified link label, step indicators and eligible field labels
and types. Step planning excludes form values, protected questions and credentials.
Sol checks page stage and navigation intent separately. Sol checks the extracted text for a single job during document preparation.
The app narrows an approved step as it completes fields and uploads in the
same document. Country and region selectors may reveal dependent fields.
New questions and changes to the stage, job, login or final controls can
require another decision. The app rechecks live controls after each
model request. Uncertain decisions pause the action. Without an unlocked
key, local matching and supported navigation remain available. Model calls can incur charges.

Sol interprets up to 20 questions together in one request. This step can
include the redacted job description and up to 100 redacted confirmed
career statements with role titles. It identifies relevant evidence for each question and names any
applicable profile detail. Then Sol has up to seven turns to read the job
description, search saved questions and confirmed career facts, inspect the
remaining choices, write a batch and use the receipts to decide what to do next.
For example, Sol can select a supported experience option and describe the
work in a follow-up. It can request an existing professional detail by name.
The desktop resolves its value locally, including a unique range for total
years of experience. A total cannot answer a question with additional
conditions such as a cutoff date. Editing such an answer leaves the
profile total unchanged. Sol can request a matching saved answer
or leave the field for you. Contact values, saved answer values, site identifiers
and source notes are excluded from the tools. Sol can only fill personal
decisions from a verified matching applicant answer for the same job.
Explicit automatic answer rules are evaluated separately on the device.
Sol can get the meaning of a question or its evidence wrong. Review the text
and choices before submitting.

Separate matching requests handle history columns, contextual rules, eligible
saved question comparisons and specialized controls. Application details list remaining empty fields after each pass.
Missing evidence, unsupported answers, pending saves and unsent edits need
individual review. Sites can save changes and files immediately. Review
all answers and submit the application yourself.

**Autofill details** shows the latest run in this form session. Active time
counts work on batches and automatic step advances. AI requests include
failed requests started by that work, excluding cache hits, shared tasks
already in progress and opening the application. The verified rate is the
fraction of attempted field writes confirmed by the site. The count starts
when a write is dispatched to the page. Skipped options, missing targets and
fields left untouched on pause contribute no writes. The review rate
counts the remaining fields among those considered, including optional
and reviewed fields. Confirmed pasted letters count as text writes. Both
rates exclude files. A local-only notice remains in details while the
indicator continues to show remaining items and pause controls. Session
totals are held in memory. Completed batches also show Sol requests, reported input
tokens, cache reads and writes, estimated USD and cost per verified field.
If any Sol call lacks a price or usage data, the cost is unavailable.
**Settings → AI usage** keeps the device-wide request history, including
requests interrupted before a batch finished.

### Form

- **My details** stores optional contact fields in `career.sqlite` without
  extra encryption. Clear a value and save to remove it.
  These fields are used locally and are not part of the model input.
- **Review form** periodically checks for visible, empty inputs on the active form.
  Exact contact labels and standard autocomplete tokens can fill locally.
  "Your name" uses the full name. "Where are you located?" uses the current
  address, while "Which location are you applying for?" uses the intended
  work location. If either location is missing, the other stays separate.
  Familiar history columns such as school, degree and employment dates use
  the selected row directly. Ambiguous labels and fields with additional
  instructions or group context remain eligible for classification. An
  unresolved dropdown can still request a separate menu decision.
  Sol can choose an affirmative experience answer with supporting evidence.
  Missing evidence never implies a negative answer. An unclassified
  Yes/No answer defaults to this application when saved automatically.
  **Match fields** sends redacted labels, groups, instructions, types, history
  sections and eligible saved question labels to Sol. Values stay local.
  Sol considers field meaning, available source types, history columns,
  memory scope and review interval together. Choices depend on whether
  the profile contains details, current roles, dated roles and confirmed
  facts. Source selection cannot supply a value. The desktop resolves details,
  reads history and computes total experience locally. It never substitutes
  total tenure for experience with a particular technology. Only Sol drafts
  open career answers. Unknown facts remain questions for the applicant.
  Under **Autofill details**, **Sol decisions** shows recent plans, matches
  and menu recovery choices, confidence and reasons for review. The app
  keeps this log in memory and excludes answers and search terms.
  Repeated fields with identical context can share a classification within
  a batch. Each row still resolves its own answer and requires a live check.
  Up to 256 confident classifications remain in memory for 15 minutes.
  Changed field metadata, menu choices or eligible saved questions invalidate
  reuse. Every write requires a fresh control and a local policy check.
- **Suggest option** sends a skills menu label and matching accepted tags
  from confirmed bullets to Sol. Sol can compare the matching skill names
  before accepting or rejecting a suggested match. Only a displayed option
  with at least 90% confidence can be suggested.
  Contact menus are matched against local option labels and values.
- **Draft answer** uses the selected job if available and reuses an answer
  for the same question, context and limit on that job. It sends new questions with the job
  context and confirmed experience for drafting. Review the
  supporting bullets and edit the answer.
  The app checks citations and numeric tokens but cannot verify every claim.
- Work history includes all jobs, even when the resume omits them. Confirmed
  statements use the selected resume order and then job citations before the remaining history. Descriptions use whole statements that fit the field.
  The form can also use education, projects and relevant skills. Check the
  profile record selected for each row, especially on partially filled forms.
- Autofill can add missing history entries where the site exposes one
  recognized add button per section. It verifies one new row after each
  click. You can also add rows explicitly. **Fill application** writes the
  ready fields on this step. A rejected field stays available for review
  while the assistant continues with the other fields.
- **Fill field** writes only the reviewed value. The app checks the identity
  and current state of the field again before writing. Sites can save a
  value immediately on change. Review sensitive questions yourself. The
  assistant excludes sensitive decisions from drafting and approximate matching.
  Detection is heuristic. Supported controls include labeled radio groups,
  affirmative checkboxes, month and year fields and searchable lists with
  a unique matching option. Verify that the website accepted each change.

### Dropdowns and searchable controls

Autofill checks the options tied to the active field. For searchable
controls it can look beyond initial recommendations. Shorter school and
employer searches can reveal more options. Shorter search terms alone
cannot authorize a selection. If a country or region selection changes the
available choices, autofill waits for a fresh scan of the dependent fields.
For school names, a single connector such as the "at" before a campus can
differ if all other words agree in order. The full campus must still match
one unique option and the site must confirm the selection.

During AI-assisted autofill, an unresolved school, degree, employer or
location menu can use one Sol decision. Local checks require the same
identifying words in order before offering a single possible equivalent.
The decision receives the field family, result count, available actions and
word patterns with numbered placeholders and a limited vocabulary of
structural terms. Names, search strings, option identifiers and the raw
answer stay local. Sol may accept the candidate, choose an available local
search strategy, wait once or leave the field for review. A new search
still requires a unique match to the original answer. Changed menu rows,
uncertain results and failed verification require review. No recovery
decision runs for manual writes, protected questions or saved answers.

- For embedded Greenhouse menus that need a keyboard action, the app
  checks the focused frame before sending Arrow Down. For Lever location
  searches, it waits for delayed results even if old suggestions stay visible.
- Search text alone does not complete a required choice. The assistant
  checks the selected label, linked identifier or other control state after
  the site responds. It stops before a pending selection if you press
  **Pause** or take over the control. Changes already made can persist.
- For supported multi-selects and tags, add one option at a time. The
  assistant keeps existing choices and leaves further additions to you.
- Tree and virtual menus need an identifiable set of choices. Ambiguous
  entries, incomplete lists and unconfirmed selections need site review.
- Enter dates as `YYYY-MM-DD` and months as `YYYY-MM`. A saved month cannot
  supply a missing day. An accessible calendar dialog can select an exact
  day on the displayed page. Choose other months on the site.

### Job and resume

Use **Job & resume** to paste a job description or select **Use page text**.
The latter imports the selection or extracts page text locally. Check that
only the intended job description is present before choosing **Analyze job**.
Review quoted requirements, supporting bullets and questions about gaps.
The job summary counts a requirement only when all its sources are linked
and an independent review finds the final wording sufficient. Profile
support remains visible separately. **Review sources** shows each claim
with all its original statements. Add and confirm facts in Career profile.

Sol selects entries, skills, headings and highlights within your section order preference. It can search
several phrases and roles at once or browse confirmed statements in pages
of 16. The local index weighs uncommon terms and diversifies the first
page across roles and distinct statements. For a material gap Sol can ask
for a semantic comparison of a page of confirmed statements. This sends
those statements to OpenAI and costs an additional request. The current
job shares retrieved IDs and searches across documents and application
answers in memory. Changing the profile revision or job description,
forgetting the job or restarting clears this research. Each writer must
still receive an actual statement before citing it. A saved resume can
supply current source references when drafting a letter after restart.
A claim may cite several facts from the same role. Sol chooses how to
surface the strongest match early. Repeated quantities help it spot
overlap without forcing any particular order or excluding distinct results.
Local checks compare quantities with individual confirmed statements,
including common units, magnitudes, approximations and bounds. For example,
100+ includes 100, while more than 100 excludes it. These checks cover
common notation and English phrases. Review wording before use.

Use **Preview**, **Save PDF** or **Copy draft** to inspect the selected version.
**Edit tailored resume** opens the actual job version. **Save version**
adds a revision. Renaming or restyling keeps the letter. Changing content
clears the coverage assessment and retires the current letter from delivery.
**Save a copy** creates an independent resume. Automatic upload requires
selected highlights. Forget the job before deleting a linked resume.

Use **Draft cover letter** even when the site has no letter field. Sol sees
the job strategy, requirements, gaps and current resume. It can draw on
additional confirmed examples. It cites facts per paragraph. Review, edit,
redraft or save a PDF. A manual edit clears generated citations. A dedicated
form control has its own instructions and character budget. A changed target
requires another draft. PDF letters must fit a single page.

**Earlier letters** keeps previous text even with learning off. Copy an
earlier letter or restore it as a new edit of a current draft that fits.
Adapting a letter to another control creates a new revision with its own
approval. An earlier approval cannot authorize it.

When learning and reuse are enabled, a separate Sol request can examine
masked differences from up to 20 pending edits. It decides whether to
retain a style preference, its lifetime and its scope for one job, one
employer or all jobs. The writer can search applicable instructions.
Other jobs' raw edits, form answers and private source notes are excluded
from that search. **Writing preferences** in job materials lets you review
and forget individual instructions. Forgetting a consulted preference
invalidates pending work. A new edit on another job can wait for the next task.
Requests use the Responses API with `store: false`. Review text for confidential
information before saving edits or enabling background preparation.

## Career profile

Open **Career profile** from the sidebar. The overview shows your contact
card, record counts by section, outstanding questions and the number of
confirmed and starred highlights. **Add details** or **Edit details** updates the same
local contact fields used in **Assistant → My details**. Select a section
to browse its records or create the first one. Open **Resumes** separately
from the sidebar to prepare documents.

### Chat with Profile Agent

In **Environment**, type a career question or describe a new job or project
in the same field you use for links. Press Enter when the action reads
**Send to OpenAI** to start chatting. You can open a link from the
same field during a chat.

Describe the change directly, for example “Shorten the Redis bullet from
my engineering job at Example.” Profile Agent can search your work and
projects by employer, title, date, summary or bullet text. It can ask
a follow-up question if several records match. You can refine a suggestion
in the same conversation.

Ask “Optimize my whole profile” to review work and projects together.
The agent can read their titles, organizations, dates, summaries and all
non-rejected bullets across two pages of up to 30,000 characters each,
including field names. The reply shows how many records were reviewed
and flags partial coverage. Request a specific experience if needed.
Education, certifications and personal details are outside this review.

**Send to OpenAI** shares the message and up to five previous exchanges, including
earlier proposals, with OpenAI. When the agent searches, the app automatically
shares matching work and project titles, organizations, dates, summaries
and bullet text. Profile IDs, contact fields, source notes, tags and rejected
bullets stay local. Check your messages and profile text for private information.

Each message can use up to three requests under **Profile chat** in AI usage.
The agent can perform two reads, including targeted searches of up to six
results each. It can only propose edits to records returned during that
turn. Cancelling cannot recall previously sent text.

Review up to 20 suggestions per reply, one at a time. **Confirm update**
immediately saves just the displayed change. **Skip** leaves it unchanged.
Expand the summary to check previous decisions. A follow-up can replace a
pending edit to the same record while keeping the other suggestions. If you
change the profile elsewhere, request a fresh review. Check new or edited bullets
separately before using them as confirmed evidence. Editing an experience
resets confirmation for its bullets. The chat stays in memory across sidebar
visits. **End chat** or restarting clears the conversation and unsaved
suggestions. Saved changes remain in your local profile.

### Answer Profile Agent questions

Opening your profile and saving changes runs a local check. **Profile Agent**
looks for missing dates, roles without bullets, overlapping dates for the
same role, repeated statements, differences in numbers, disputed claims
and bullets awaiting review. These are prompts to check your records.
Different contracts or measurement periods can explain apparent conflicts.

Choose an issue group to review it first or **Review questions** to work
through the queue. Missing dates can be updated directly in the question.
On an empty profile, choose **Start with guidance** for help adding a record. Compare both records
when shown and select the one you want to correct. Choose **Skip for now**
to leave a record alone. **Review answer** shows the proposed update and
its effect on existing confirmations. Only **Confirm update** saves a change.
Leaving a question discards the unsaved answer. New and edited bullets need
a separate accuracy review before they can appear in drafts. Excluding a
bullet marks it rejected and keeps its history in the profile.

For optional follow-up questions, choose **AI review** on the overview
or **Check bullets with AI** inside the review.
Select up to 20 confirmed bullets and check for sensitive information.
**Send selected to OpenAI** shares numbered excerpts. The agent can request
the full text of any selected bullet. It can only ask about statements it has
read in full. Up to three requests can use these texts. Source notes, profile
IDs and My details fields are excluded. The agent can flag possible conflicts
or ask about individual contributions and outcomes. Your answers stay on this device. Check
**Settings → AI usage → Profile questions** for usage.

### Import a resume

1. Choose **Import resume** and select a text PDF, DOCX, UTF-8 Markdown, TXT,
   JSON or YAML file. The size limit is 10 MB and PDFs can have up to 20 pages.
   JSON and YAML previews support 80,000 characters, other formats 40,000.
   Text extraction runs locally. Convert image-only scans to searchable text first.
2. Check the preview for reading order or missing content. Edit or remove
   sensitive information. Changes affect this import only.
3. Choose **Review locally** for labeled contacts, roles such as
   `Engineer | Example | 2021-08 – 2023-10`, bulleted lines and comma-separated
   skills. For JSON Resume data in JSON, YAML or YML, local review reads
   contacts, work, education, projects, certificates and grouped skills.
   Projects without an entity are independent. Highlights from both
   `highlights` and `optionalHighlights` appear together. Entries missing required fields are skipped. YAML aliases are disabled. Keep the edited preview valid
   JSON or YAML for local review. This route works offline without a key.
4. Alternatively, check the consent box and choose **Send to OpenAI for review**.
   Supported JSON Resume data is parsed locally first. When extraction is
   needed, the app sends all preview text, including remaining personal information,
   and page numbers to `https://api.openai.com/v1/responses` with `store: false`.
   The original file, path, filename and saved profile are excluded. Editing
   the text or choosing another file resets consent. Cancelling a request
   cannot recall text already sent and charges may still apply.

### Explore a folder

Choose **Career profile → Explore folder → Choose a folder** to explore
on this device. No key is needed. The app ranks up to 32 files (40 MB)
by name and text, prioritizing source resumes such as `resume.json`. It
prepares a local review automatically from up to eight suggested documents
and 80,000 characters. It skips identical text, documents in the current
review and previously imported text. If no review can be prepared, you can
inspect the available files and select them manually. Local extraction
recognizes structured text, including consecutive role and company or degree
and school lines. Only **Confirm & import** updates the profile.

Choose **Explore with OpenAI instead** and pick a folder. The native
picker grants access for one session. Choosing a folder alone does not
start a request. Remove private documents and secrets before starting.
**Allow & start exploration** authorizes OpenAI to receive file and folder
names, relative paths and the full extracted text of up to eight documents
in this session. The absolute folder path, original files and saved profile
stay on this device. Text can be reused in later requests in this session.

The Discovery Agent lists directories, searches names and reads relevant
PDF, DOCX, Markdown, TXT, JSON and YAML files without further prompts.
It can follow leads into other subfolders. **Exploration activity** shows
recent actions. AI exploration has no per-document or total character cap.
The model's context window still applies. Large requests can fail or cost
more. Local reading is limited to 40 MB per session, 10 MB per file and
20 pages per PDF. Fewer slots are available when a pending review is nearly full.

**Include build folders** lets listings and searches enter dist, build, out
and target subfolders for this session. It starts off for each new folder.
Hidden entries, symbolic links, temporary Word files, dependencies, caches
and coverage directories stay excluded.

Discovery uses up to 12 billable requests to
`https://api.openai.com/v1/responses` with `store: false`. Cancelling stops
further work but cannot recall data already sent. Only completed suggestions
with verified source text join **Profile review**.

After a confirmed import the app remembers a SHA-256 fingerprint of each
preview that contributed an accepted item in `operations.sqlite`. In manual selection, matching previews are marked **Previously imported**. Changes to the text allow a file to be suggested again.

### Profile review

The app keeps one pending review of up to 16 documents in `career.sqlite`.
It includes filenames relative to the chosen folder, suggested values and
source excerpts without extra encryption. **Add folder** appends documents
before you start selecting or starring items. Suggestions with the same
section, title, organization and dates appear under one heading. Expand
the source count to see filenames, source quotes and PDF pages. When documents disagree about a contact field,
choose one value. The app checks for duplicate bullets and conflicting dates
across documents and against the saved profile. **Review later**
keeps the suggestions available through **Review import** after a restart.
Selections and unsaved stars reset when you leave the review. **Discard review** removes the
pending suggestions without changing your saved profile.

Check source excerpts, PDF page numbers, dates and tags before selecting
items. AI extraction checks quotes against the preview but can associate text
with the wrong role. Check the section assigned to each entry.
Exact matches reuse existing experiences. **Select all new** skips repeated
items, contact replacements and conflicting dates. Select a replacement
individually to overwrite a saved contact. A different date range creates
a separate experience. Standalone skills enter the tag library.

**Confirm & import** saves the selected items together and discards the rest.
Selected bullets and their tags become confirmed evidence immediately.
Stars on selected bullets are saved as preferences. Starring a bullet alone
never selects it for import.
If the profile or contacts changed during review, reload and check again.

### Enter information manually

1. Choose **Work experience**, **Projects**, **Education** or **Certifications**.
   Use the add button in the list to enter another record.
   A project can stand alone or link to a saved work experience. Its
   organization is optional. Removing a job leaves related projects intact.
   Local text import recognizes a line such as `Project: Offline search`
   followed by bullets. A company line immediately after the project name
   links it to that organization instead.
2. For work and projects, choose **Add bullet** and write one point in your own words. Add a source
   reference unless you are relying on your own recollection. References are
   text notes. The app does not read the files they describe.
3. Optionally add comma-separated tags. Commas inside matching parentheses
   stay in one tag, so `Cloud tools (Queues, Functions), SQL` creates two tags.
   Use **Technology** for tools such as
   Redis, **Skill** for techniques such as performance optimization and
   **Competency** for behaviors such as teamwork. Each bullet can have several
   tags of any type.
4. Search within an entry or filter by skill or keyword. **Needs review**
   includes unconfirmed and disputed bullets. Use the star next to a bullet
   to mark or clear a preference without changing its review status. When
   writing resumes or answers and suggesting cuts, the AI can favor starred
   bullets among equally relevant options. A star never guarantees inclusion.
   Expand **Source & review** to see the source and review status. Choose **Confirm bullet** if it is
   accurate. Use the status menu to flag a dispute or reject a bullet.
5. From the overview, open **View confirmed highlights** to read the original text. **Filter by tag**
   finds matching bullets across experiences for a job or application question.
   **Review sources** returns to the corresponding experience.

Tags filter the evidence preview. The document editor lists skills separately. Changing only
tags preserves the review status. Changing the bullet text or source clears
confirmation. Changing an experience clears confirmation for all its bullets.
Deleting an experience deletes its bullets.

### Save and export resumes

Open **Resumes** from the sidebar. Switching sidebar destinations keeps
the current draft open during the session. Save changes before restarting. A new version starts with up to six jobs,
three projects and four education entries in profile order, with up
to two confirmed highlights per job or project. New resumes and job
analyses use one **Technical Skills and Certifications** section. The
skills list comes first. Each credential retains its issuer, dates and
link when available. If only one type is selected, the heading names
just that type. One page starts with up to eight skills and one
certificate, Auto with ten and two, and two pages with fourteen and
two. Turn off **Combine skills and certifications in one section** to
group skills by category and move certificates separately.
Select other highlights, summaries and coursework as needed.
Choose contact fields from **My details** and use the arrows to change order
within sections. Use **Save version** or **Save a copy** to keep a selection.
While saving, you can zoom the preview. Layout changes and suggestions
become available again when the save finishes or fails.

The live preview shows the PDF compiled locally by Tectonic. It refreshes after
you pause editing. Zoom from 10% to 200% to check text or choose
**Fit page** to follow the available space. Zooming keeps the current page in view. In **Design**, choose Classic, Modern or Compact and customize
the font, size, margins, spacing, dates and section order. Choose Letter or A4
and **Auto** or a one- or two-page limit. Auto uses measured text heights
to choose one page when readable or balance two pages at entry boundaries.
It stops at 10 pt unless you explicitly chose smaller text. Automatic fitting
tightens spacing first, then reduces margins and finally type size. Explicit
page limits allow fitting down to 9 pt. The status bar shows page
usage and any adjustments. If the selection still overflows, reduce content or
increase the limit before exporting. No highlights are removed automatically.

**Suggest shorter content** opens an optional review. Check the highlights
and optionally paste a job description. Only **Send to OpenAI** sends those
texts along with stars, highlight types and heights, page usage, page limit, paper,
template and section order. Contact fields, source files and other profile
records are excluded. Remove any sensitive text from your selection first.
Sol can measure and revise suggestions in the same editor used for job
materials. Each candidate requires independent review. Review proposed
cuts, shorter wording, template and section order individually. With fixed
order, Sol keeps the open draft’s section order, including manual changes.
The app measures the checked changes locally. **Apply selected** changes only
this draft. **Restore original wording** restores selected highlights from the
profile. See **Settings → AI usage → Resume layout** for request totals.

Saved versions in `career.sqlite` keep IDs, ordering, design and any approved
wording overrides. Selecting an earlier revision starts an unsaved draft.
The picker shows the source revision and the editor identifies the latest
saved version. **Save version** adds a new revision. **Save a copy** creates
an independent resume. **Delete resume** removes the entire saved resume
and all its revisions, including when the editor shows an earlier draft.
A linked job or a newer saved revision prevents deletion.

Saved resumes use current contact and profile values. Reopening
drops removed entries and unconfirmed highlights. Wording overrides expire
when the underlying highlight loses its original confirmation. Export a file
to keep a fixed record of what you sent.

Classic uses a centered XCharter header and ruled sections inspired by the
Resume project. Modern uses left-aligned Heros with green accents. Compact
uses Termes with tighter spacing. Older font selections map to bundled
substitutes. Noto Sans CJK covers Chinese, Japanese and Korean text.
Missing glyphs and overflowing lines block export.

**PDF proof** checks the extracted text against the selected content in
reading order. Expand **Read PDF text** to inspect each page locally. Review any differences before applying. **Export PDF** and
autofill reuse the compiled PDF for unchanged content in the same window.
Cover letters use the same offline compiler. **LaTeX project (.zip)** includes
the PDF, source, required fonts and notices. Compile `resume.tex` in the
extracted folder with Tectonic or XeLaTeX. **Export .tex** saves only the source
and expects the same fonts alongside it. **Export DOCX** creates editable
paragraphs with page breaks. Word can reflow text when fonts differ.

### Skills

Saving a bullet creates or reuses shared tags. Open **Skills** to search by
name, group or alias and edit shared tags. Use **Add skill** to add a standalone
skill. **Resume group** controls grouping in the editor and exported document.
Choose the confirmed count next to a skill to see its linked evidence. For example, give
PostgreSQL the alias Postgres to reuse the same technology with either spelling.
Within each type, names and aliases must be unique after normalizing case and
whitespace. Matching uses whole names, so C and C++ stay separate. Deleting
a shared tag removes it from every bullet without deleting the bullets.

The preview uses record IDs and the profile revision to identify its inputs.
It excludes source notes and experiences without matching confirmed bullets.
Manual tag assignments are accepted immediately. The data model also supports
agent suggestions. Only accepted links qualify for tag matches, and a rejected
link prevents repeated suggestions for the same bullet. The app does not
generate suggestions or complete questionnaires automatically.

### Local storage

The desktop app stores this profile in `career.sqlite` in Electron's `userData`
directory without additional encryption. This database is separate from
website storage. See the assistant section for
the information sent to OpenAI when you request help.

At startup the app imports **My details** from the local shell's browser
storage into `contact_details` and removes the old entry after success.
Existing SQLite details take precedence on retry. Contact edits leave the
resume evidence revision unchanged. Keep `career.sqlite` with your personal
backups. Usage history and the encrypted API key are separate.

The app creates the complete career schema (v16) and operations schema (v4)
only in empty databases. **This version cannot open a v15 or older career database.**
There is no migration or compatibility reader. Keep the original database
and its backups intact. Use a separate, empty profile to try this build.
The app rejects unsupported versions without rewriting data.
Work, projects, education and certifications have explicit sections.
Each highlight belongs to one job or project. Shared tags require a type.
The single record in `sol_preferences` holds autonomy, background access,
document choices, memory, writing instructions and design defaults.
Use XCharter, Heros, Termes or Pagella for resume drafts. Encrypted settings
store the API key alone. Unsupported files remain locked.

## Browse jobs

On first launch, **Environment** offers shortcuts to [LinkedIn Jobs](https://www.linkedin.com/jobs/search),
Indeed and Glassdoor. Paste a job or application link and press Enter or choose
**Open** to open it in a new tab. The input accepts HTTPS URLs and adds HTTPS
to bare domains. Messages go to [Profile Agent](#chat-with-profile-agent)
when you press Enter or choose **Send to OpenAI**. Check the action before submitting.
Unsupported links and malformed addresses detected by the app stay local.
The address bar on an open site only navigates within the current tab.

Drag a shortcut onto another card to move it to that position. Choose
**Manage shortcuts** to add an HTTPS address and an optional name. A blank
name uses the hostname. Use the pencil to edit a name or address, then choose
**Save changes** to keep the shortcut in place or **Cancel** to discard edits.
Drag rows or use the arrows to reorder them. The trash button removes a
shortcut. Changes are saved as you make them, even if you remove every
shortcut. Choose **Done** to return to the cards. When the list is empty,
choose **Add shortcut** to add a site. Save only links you want
to keep in plain text on this device.

- Links that request a new window open in a sidebar tab. For a same-page
  link, use **Back** to return or right-click the link and choose **Open Link
  in New Tab** to open it in the background.
- Choose a tab to resume its page, including after visiting **Career profile**,
  **Resumes**, **Background tasks** or **Settings**. Each tab keeps its own history and live form during the
  session. Choose **New tab** or the house button to return to **Environment**
  without replacing an open page.
- Drag tabs to reorder them. Use the close button or middle-click a tab to
  close it. Closing the last tab while browsing returns to **Environment**.
- Recognized sign-in windows stay attached to the originating tab. Use
  **Close popup** to return. Other sign-in pages can open as regular tabs.

Get Hired reopens the last workspace screen, remembers whether the sidebar
was collapsed and keeps tabs in order. Only the selected page loads on startup.
Other sites load when selected. The app stores these preferences, the ordered
shortcut list and open HTTPS URLs in
`preferences.sqlite` under Electron's `userData` directory without encryption.
URLs can include sensitive paths, query parameters and fragments. Close a tab
to remove it from the saved workspace. Recognized sign-in URLs, common token
links and popups are excluded. If the current page cannot be restored, the app
opens **Environment**. Page history and unsaved form contents are not restored.

Cookies and site storage persist separately in Chromium, so accounts can
remain signed in. Remote pages have no application
preload or Node access. The browser blocks permission requests, site downloads
and non-HTTPS navigation. A popup may start at a blank page.
Use this development build only on trusted recruiting sites.

## Desktop controls

The interface follows the system color scheme. Collapse the sidebar for an
icon-only view. Use Command on macOS or Ctrl
on other platforms with these keys, even when the page has focus.

| Key             | Action                                                                                 |
| --------------- | -------------------------------------------------------------------------------------- |
| `T`             | Show Environment to open a new tab.                                                    |
| `W`             | Close the current popup or tab while browsing.                                         |
| `1` through `8` | Select a tab by position.                                                              |
| `9`             | Select the last tab.                                                                   |
| `L`             | Select the address or the shared Environment input. Escape discards address bar edits. |
| `R`             | Reload the active page.                                                                |
| `\`             | Collapse or expand the sidebar.                                                        |

With a tab button focused, use Up or Down to move focus, Enter to select,
Alt/Option + Up or Down to reorder, and Delete to close the tab.

## Workspace and checks

Run `pnpm format` to format maintained source files with Oxfmt.
Validation runs `pnpm format:check` with four spaces, a 120-column print width
and `objectWrap: "collapse"`. Oxlint runs type-aware JavaScript and TypeScript
checks. Stylelint checks CSS. ESLint checks Astro templates and their scripts.

[Desktop](apps/desktop/src) assembles the browser packages in `main/`, exposes
the IPC bridge in `preload/` and renders the React interface in `renderer/`.
Vite builds the UI and esbuild bundles the main and preload scripts.
Production builds report the minified byte size of the renderer entry and
all static imports, counting shared JavaScript chunks once. The same build
runs in CI and fails above 350,000 bytes. Dynamic imports stay outside this
startup budget.

The shell keeps navigation, page observation, draft state and task
subscriptions available. Settings, background tasks, the career workspace,
resume editor and import review load on first use. Recognizing an application,
sign-in page or job posting can preload the relevant workspace code without
opening it. PDF parsing and rendering load only when requested.

The [desktop IPC contract](apps/desktop/src/shared/ipc.ts) maps the four
renderer APIs to requests, one-way commands and events. The
[preload](apps/desktop/src/preload/index.ts) exposes only named methods.
It attaches state listeners before requesting an initial snapshot and
returns a separate unsubscribe function for each listener.
The [window](apps/desktop/src/main/window.ts) assembles a complete set of
[feature handlers](apps/desktop/src/main/ipc). They share a per-window
transport, main-frame checks and cleanup. Validate inputs in the owning
handler or service even when the channel is typed. Return expected failures
through the feature API. Unexpected exceptions reject the request without
passing native error details to the renderer.

The [page observer](apps/desktop/src/main/observer.ts)
shares a document snapshot across the toolbar, form review and background
job preparation. DOM changes invalidate the snapshot, with periodic
refreshes for changes the observer misses. Writes inspect the live control
again. Sign-in follows a separate site-specific opt-in.

### Application code

- [Application rules](packages-career/application/src) own field policy,
  memory scope and suggestions. Both preview and execution use
  `answerAction` to route a field and `canSolve` to check eligibility for Sol.
  `fieldKey` identifies equivalent controls across scans for retention
  and retry tracking. The [preference helpers](packages-career/application/src/preferences)
  share the same terms for reading and learning a rule.
- [Assistant decisions](packages-agent/assistant/src/application) build
  public model inputs and plan application steps. [Field interpretation](packages-agent/assistant/src/application/interpret.ts)
  validates references to available records and applies confidence thresholds.
  [Sol](packages-agent/assistant/src/application/solve.ts) calls
  `interpret_form` once. Its decisions bind each field to a purpose, search
  terms, evidence, detail key and retention plan. The writing loop can use
  a subset of the approved evidence after retrieval. It cannot expand
  its permissions. [Memory search](packages-agent/assistant/src/application/memory.ts)
  provides field-specific references through `search_memory` and metadata
  through `inspect_memory`. [Application policy](packages-career/application/src/policy.ts)
  authorizes explicit edits, automatic writes, rules, memory, history
  expansion, document delivery and navigation. The executor supplies fresh
  observations and checks the result. Only Sol can request a job-bound
  personal answer through a reference. Sol can propose retention of a future
  applicant edit. The local store requires trusted input, preserves conflicts
  for review and accepts deletion only through a user action.
- [Desktop application actions](apps/desktop/src/main/application) recheck
  the live field, write answers and commit verified changes. A verified
  reuse links the field to the saved answer ID and version for later edits.
  [Job tasks](apps/desktop/src/main/application/work.ts) share in-flight
  requests and cancel reports and answer drafts when a job is forgotten. The
  [page readers](apps/desktop/src/main/page) and [control helpers](apps/desktop/src/main/controls) execute in the isolated
  page world. Pass all runtime dependencies explicitly across that boundary.
  [Control descriptions](apps/desktop/src/main/controls/describe.ts) keep row
  identity stable for [edit tracking](apps/desktop/src/main/controls/learning.ts)
  and [verified writes](apps/desktop/src/main/controls/fill.ts).
- The form control engine shares [adapters](apps/desktop/src/main/controls/adapters.ts)
  and [menu inspection](apps/desktop/src/main/controls/menus.ts) between
  top-level and embedded forms. [Option plans](packages-career/application/src/options.ts)
  keep local matching separate from [candidate discovery](apps/desktop/src/main/controls/candidates.ts).
  A [menu interaction](apps/desktop/src/main/controls/interaction.ts) keeps
  DOM references in the original frame. Before each subsequent action the
  main process rechecks cancellation and page identity. The
  [selection check](apps/desktop/src/main/controls/receipt.ts) reads the
  result again after rendering. A replacement node can verify a write but
  cannot authorize a repeat click.
  [Menu recovery](packages-agent/assistant/src/application/recovery.ts)
  builds the allowed choices locally. The model cannot return a selector,
  an arbitrary query or a new answer.
- [Application UI](packages-ui/workspace/src/application) keeps manual
  [review and edits](packages-ui/workspace/src/application/review.ts) separate
  from [automatic writes](packages-ui/workspace/src/application/autofill.ts).
  Both use the same field policies. The [job observer](packages-ui/workspace/src/application/job-observer.ts)
  tracks the selected job across page changes and profile revisions.
  The [application session](packages-ui/workspace/src/application/session.ts)
  owns cancellation, autofill progress and per-tab attempt bindings. It uses
  the same [job identifiers](packages-career/application/src/route.ts) as
  the desktop tracker and SQLite posting lookup.
  The [batch selector](packages-ui/workspace/src/application/batch.ts)
  checks pending fields, history rows and attachments before starting a plan.
  The [shared status](packages-ui/workspace/src/application/status.ts) drives
  the indicator and the [on-demand details screen](packages-ui/workspace/src/application/details.tsx).
  [Quick answers](packages-ui/workspace/src/application/quick-answers.ts) map
  edits from the isolated indicator to the current review plan. The indicator
  only gets display labels, menu options and temporary keys. The workspace
  maps them back to live fields and applies the shared retention policy.
  The [batch runner](packages-ui/workspace/src/application/run-batch.ts)
  checks the plan and cancellation signal before writing. The
  [advance timer](packages-ui/workspace/src/application/use-advance.ts) cancels
  when its step or session changes.
- The [tracker](packages-ui/workspace/src/tracker.tsx) filters records for
  the list, board and insights. [Record operations](packages-ui/workspace/src/tracker/use-records.ts)
  handle requests, refreshes and the selected application.
  [Tracker storage](packages-career/storage/src/tracker) separates posting
  matching, status history and frozen snapshots.
- The
  [browser session](packages-ui/workspace/src/browser-session.ts) owns tab
  subscriptions, focus, viewport sizing and per-tab draft cleanup.
  [Navigation](packages-browser/navigation/src/session.ts) distinguishes
  restorable tabs from live pages. The [desktop viewport](apps/desktop/src/main/viewport.ts)
  manages native view bounds and keyboard shortcuts.

### Career UI

- The [profile](packages-ui/career/src/profile) keeps revision checks and
  post-save navigation in [useProfile](packages-ui/career/src/profile/use-profile.ts).
  The experience browser owns list scrolling and editor selection.
  [Profile questions](packages-ui/career/src/profile/use-questions.ts) track
  skipped and suggested items independently of saved [application answers](packages-ui/career/src/answers).
- [Local scans](packages-ui/career/src/folder/local.tsx) and [agent exploration](packages-ui/career/src/folder/agent.tsx)
  have separate lifetimes. Only the agent subscribes to document requests.
  [Local import](packages-career/profile/src/local) parses structured resumes
  and plain text separately and validates both against the same draft schema.
- [Resume versions](packages-ui/career/src/resume/use-versions.ts) own draft
  changes and persistence. [Selection rules](packages-ui/career/src/resume/selection.ts)
  distinguish moving an experience from removing it.

### Workspace packages

| Private workspace                                                  | Responsibility                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [@get-hired/agent-assistant](packages-agent/assistant/src)         | Application, Resume, Profile and Discovery agents, their tools and evidence checks.               |
| [@get-hired/agent-runtime](packages-agent/runtime/src)             | Task identity, model requests, request limits, cancellation, tool validation and usage reporting. |
| [@get-hired/agent-settings](packages-agent/settings/src)           | BYOK validation, encrypted key storage and local AI usage accounting.                             |
| [@get-hired/browser-core](packages-browser/core/src)               | Default site shortcuts, workspace state, commands and the desktop bridge contract.                |
| [@get-hired/browser-environment](packages-browser/environment/src) | Desktop User-Agent setup before creating sessions or windows.                                     |
| [@get-hired/browser-session](packages-browser/session/src)         | The persistent `persist:applications` site partition.                                             |
| [@get-hired/browser-navigation](packages-browser/navigation/src)   | Tabs, sign-in popups, history, SQLite workspace preferences and HTTPS validation.                 |
| [@get-hired/browser-permissions](packages-browser/permissions/src) | Sandbox settings, permission decisions and download policy.                                       |
| [@get-hired/career-application](packages-career/application/src)   | Job materials, history ordering, field matching, answer reuse and write permissions.              |
| [@get-hired/career-profile](packages-career/profile/src)           | Career records, validation, review rules and confirmed resume evidence.                           |
| [@get-hired/career-tags](packages-career/tags/src)                 | Tag types, name normalization and alias matching.                                                 |
| [@get-hired/career-storage](packages-career/storage/src)           | Local SQLite storage and revision checks in the main process.                                     |
| [@get-hired/release](packages-tools/release/src)                   | Product versions, quarterly release history and recovery of interrupted version changes.          |
| [@get-hired/ui-career](packages-ui/career/src)                     | Career profile editor, folder discovery, document parsing, import review and resume preview.      |
| [@get-hired/ui-brand](packages-ui/brand/src)                       | Original domain wordmark for the sidebar and desktop icon.                                        |
| [@get-hired/ui-theme](packages-ui/theme/src)                       | SudoUI theme, Get Hired colors, sizing and focus styles.                                          |
| [@get-hired/ui-browser](packages-ui/browser/src)                   | Environment, site navigation, sidebar, address bar and page controls.                             |
| [@get-hired/ui-settings](packages-ui/settings/src)                 | OpenAI key management, model information and usage statistics.                                    |
| [@get-hired/ui-workspace](packages-ui/workspace/src)               | Browser layout, application progress and local workspace screens.                                |

The shared Agent Runtime limits each task to its own tools.
The Profile Agent inspects a snapshot for questions and can suggest
independently reviewable changes across multiple records. The model has no write tools. The career update
transaction checks the revision again when you approve an answer or chat suggestion.
The Application Agent inspects fields and reads job text locally. Explicit
row additions and field writes use local tools bound to the reviewed button
or field and value. Sol sees redacted prompts and numbered choices. Its
application tools bind answers to live empty controls and accept citations
only for evidence returned in this session. The desktop checks the current
step, profile revision, policy and control identity before dispatch. No tool
accepts selectors, executable content, navigation targets or submission. The
[document editor](packages-agent/assistant/src/editor.ts) exposes read,
create, edit, compare, render and review operations over task-local
drafts. The editor sees its remaining turns and independent checks, estimated
spend and the status of each candidate. A single create or edit action
can measure, request independent review and deliver on approval. Sol can
also keep candidates for comparison and choose an approved draft. A change
creates a new candidate. Recreating identical content with identical
review context reuses the draft within that task. The reviewer sees the
rendered reading order, with authored lines keyed to their original edit
positions. It must assess every line and report document issues separately
from line corrections and optional suggestions. Sol can fix multiple lines
and remove others in one edit, then measure and review the result once.
The local TeX compiler measures page usage.
Only the reviewer assesses coverage against the final wording. The
application verifies the cited sources before counting a requirement. Review failures that require operator action stop
the task immediately. The editor has no page or profile editing tools.
The [revision store](packages-career/storage/src/revisions.ts) checks the
expected head before appending and tracks evidence dependencies. A single
transaction records accepted work and any [writing memory](packages-career/storage/src/document-memory.ts).
Job preparation and job-specific answers can run from captured inputs without a live page.
A profile revision change invalidates pending work based on older evidence.

All four agents use the shared sequential Pi Agent Core loop. Each loop
exposes only the tools allowed for that action and a single tool to
return a structured result. On the last turn document tasks can select an approved
version, deliver a candidate through independent review or decline.
Other loops reserve the last turn for their terminal tool.
Tasks with only a terminal tool use one turn. Local rules still
handle standard fields, profile checks, citations and resume formatting.

| Action                                                  | Maximum OpenAI requests per action                                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Decide an autofill step                                 | 0 for a locally confirmed or reused step, otherwise up to 1 Sol decision request   |
| Complete up to 20 ordinary application questions | 1 Sol interpretation and up to 7 Sol turns, including the final answer batch |
| Match up to 8 fields                                    | 1 Sol interpretation             |
| Classify up to 8 eligible Workday questionnaire prompts | 1 Sol decision request |
| Check job conditions for up to 8 supported questions    | 1 Sol decision request, 1 optional city lookup and 1 optional Sol rule comparison |
| Suggest an option                                       | 1 Sol classification and up to 2 Sol turns                                         |
| Recover an unresolved autofill menu                      | 1 Sol decision per field, up to 3 recovery requests per write batch                |
| Identify resume and cover letter controls | 1 Sol classification for new public controls |
| Prepare a job or write a cover letter | 10 editor turns, up to 8 semantic lookups and reviews combined, and 1 optional style extraction |
| Draft an ordinary answer | 3 Sol turns |
| Suggest shorter resume content                          | 7 editor turns and up to 5 independent reviews |
| Profile chat message                                    | 3 Sol turns                                                                         |
| Check selected profile bullets                          | 3 Sol turns                                                                         |
| Explore folder                                          | 12 Sol turns                                                                        |
| Import one resume                                       | 1 direct extraction request                                                         |

Each model request has a one-minute timeout. Document writing, layout suggestions, style extraction and reviews share a four-minute deadline per task. Other tasks except folder discovery
have a two-minute deadline. Classification and subsequent turns
share a task ID. AI usage counts each request separately.

In folder discovery the model can repeat directory listings, filename searches
and requests to read documents. Only session-local entry numbers are accepted.
The renderer extracts the requested text locally and the main process checks
the session, filenames, duplicates and remaining document slots. All requests
share a task ID and appear under **Explore folder** in AI usage. A final
proposal ends the loop. The main process checks proposed quotes against
the extracted text and page numbers. Only the local review handler commits selections.

The workspace measures the available page area. The desktop window validates
the IPC sender and positions the native web view below the toolbar and beside
the sidebar. The UI uses SudoUI buttons and native selects. Address
validation uses the Electron-free `@get-hired/browser-navigation/url` entry.
The browser, career and UI packages ship with the desktop version.

- `make compile` checks TypeScript. `make test` checks navigation boundaries,
  BYOK storage failures, folder scope, structured imports, career schema validation,
  tag matches, resume evidence, release recovery and publishing retries.
  These checks run without a model key. Run live checks separately for changes
  to model behavior. CI does not exercise AI responses or application writes.
  `make build` produces the unpackaged app under `apps/desktop/dist`.
  On first build, [the resource script](apps/desktop/scripts/tex.ts) downloads
  Tectonic 0.17.0 from GitHub, the locked TeX Live subset from
  data1b.fullyjustified.net and Noto Sans CJK from GitHub. Keep HTTP range
  requests enabled. The script verifies SHA-256 digests and reuses
  `apps/desktop/dist/tex`. Packaged builds include these resources and
  require no TeX installation or runtime downloads. The first compilation
  builds a local format cache. Only generated templates run in untrusted
  mode in temporary directories. There is no raw LaTeX input.
- `make lint` checks Astro ESLint, Oxlint (including React hooks and
  type-aware rules for production and tooling), Stylelint, workspace
  boundaries and workflow pins. Run `make format` to format sources or
  `make lint-fix` for automatic lint fixes and formatting.
- `make check-boundaries` rejects cycles in workspace dependencies and
  source imports, including type-only imports. Use declared dependencies
  and public package exports for cross-package references.
  `make check-workflows` requires full commit SHAs for external actions.
- `make validate` checks Oxfmt formatting and runs compilation, lint, release preview, tests and both builds,
  then checks the inventory, dependency ordering and headers without
  rewriting sources. Desktop CI runs the same checks before smoke testing.
- `make smoke` builds and runs Playwright against Electron with a temporary
  profile. It checks browser isolation, navigation, tabs, popups, account
  controls, local resume review, settings, application tracking and restart
  persistence on a graphical desktop. It uses local pages and a disposable
  string to check encrypted storage. It makes no model calls.
- `make test-ai FORM_URL='<public application URL>'` runs the
  [read-only live check](apps/desktop/scripts/live-autofill.ts) on a graphical
  desktop. Use a public HTTPS form on a supported board without a query or
  fragment. Provide `OPENAI_API_KEY` through the test environment. Without
  it the check exits before launching Electron. It never opens the desktop
  key store. The check times out after three minutes. Each run can make up
  to two paid Sol requests for step planning and field matching. It opens a
  fresh in-memory browser session and sends eligible public form metadata. It reads no
  applicant profile, fills no fields, uploads no files and never submits.
  Check the reported plan, mappings and confidence against the live labels.
  This checks one group of up to eight eligible fields. It cannot measure
  site acceptance, document upload or end-to-end fill accuracy.
- From `apps/desktop`, run `node scripts/test-ai.ts --evaluate` with
  `OPENAI_API_KEY` or explicitly set `LIVE_KEY=development`. The
  [memory evaluation](apps/desktop/scripts/evaluate-memory.ts) runs Sol
  against three offline forms using Lever, Greenhouse and generic markup
  in English, Chinese and Spanish. No board receives a request. The test
  checks shared preferences, a job-specific paraphrase, missing evidence
  and changed conditions. It measures completion on supported questions,
  incorrect writes across all controls, forms requesting applicant input,
  request count and estimated cost. Allow up to 24 paid requests. Use it
  outside CI. The synthetic cases do not establish live site coverage.
- `make test-application FORM_URL='<public application URL>'` **writes fictional
  answers and uploads documents to a live site**. Run only with permission.
  Use a direct Lever `/apply` or Ashby `/application` URL with a job UUID. Recognized tracking parameters are allowed.
  The [runner](apps/desktop/scripts/live-application.ts) opens the built desktop
  in a disposable profile with [fictional experience](apps/desktop/scripts/live-profile.ts).
  It uses `OPENAI_API_KEY` by default. Explicitly set `LIVE_KEY=development`
  to read the encrypted development key into the temporary session instead.
  `LIVE_REQUESTS` sets the paid request limit from 1 to 12 per run, default 12.
  The runner blocks submission controls, restricts network writes and closes
  the test window automatically. Sites may retain uploads and form changes.
  It prints the temporary evidence directory with form and status screenshots,
  usage, attachment receipts and outstanding required fields. It makes no
  manual corrections. Check the remaining fields and upload evidence even
  if the command succeeds. Keep these checks outside CI.

## Maintenance

`make organize` sorts dependency keys and workspace entries, refreshes the
[cloc inventory](config/cloc-includes.txt) and generates source headers with
the author `GetHired Contributors`. Use `ARGS=--dry-run` for a preview.
Individual targets include `sort-dependencies`, `sort-workspace`, `sort-all`
(or `sort`), `refresh-cloc` and `comment`. `make cloc` also requires the cloc CLI.

- `make depcheck` reports outdated packages and GitHub Actions.
- `make update-dependencies` selects stable catalog releases up to the
  latest tag, including majors, subject to the one-day minimum release
  age. TypeScript stays under manual review.
- `make update-actions` updates GitHub Actions and checks the resulting
  pins. `make update-all` runs dependency and action updates together.
- `make update-self` separately updates the repository's pnpm pin and
  lockfile, using the same release age. It leaves the global CLI alone.
- `make ud` updates within constraints and deduplicates the lockfile.
  `make iud` installs with a writable lockfile first, then runs `ud`.
- Use `make -n` to inspect recipes. Pass `ARGS=--dry-run` to update targets
  to query candidates without applying changes. For `ud` and `iud` the
  preview lists compatible direct updates and describes the lockfile steps.
  Review the resulting diff and run `make validate` after applying updates.

## Desktop versions

[version.json](apps/desktop/version.json) owns the desktop version and
positive build number. The packager injects the version into the staged
application. Shared packages ship with that version.

Record user-visible changes in `.changeset/*.md`. Use `make changeset` for
an interactive patch note or supply a bump and summary.

```sh
make changeset TARGET=apps/desktop BUMP=minor SUMMARY="Describe the user-visible change."
make version-dry-run
make version-packages
```

The read-only preview shows the pending notes and the next version. The
highest requested bump wins. Apply increments the build once, updates
[quarterly history](apps/desktop/.changeset/history) in UTC, writes the
manifest and consumes the notes. Each quarter records the changelog and
a `ledger.yaml` with the version chain, build numbers and note digests.
The planner parses the combined ledger and verifies the new entry before
writing files or consuming notes.
Review all these files together before merging to `main`.

Pass `CHANNEL=beta` to preview or apply a new beta series. Further changes
increment the beta serial by default. Use `CHANNEL=stable` to publish the
series as a stable version with the accumulated beta notes. Only this
promotion can advance the version without pending changes.

If interrupted, rerun `make version-packages`. The local recovery journal
in `.changeset/.release-apply/` completes the original changes, leaves later
notes pending and stops on conflicting edits. Local commands do not commit,
tag or publish.

## Packaging and delivery

`make package` creates an unpacked app for the current host. Run
`node scripts/testing/packaged.ts` on a desktop to check the packaged
binary with a temporary profile. `make dist` creates installers in
`apps/desktop/dist/release/`. It checks sizes and SHA-512 hashes against
the updater manifest and copies stable installers to `apps/desktop/dist/downloads/`.
Run `node scripts/testing/artifacts.ts` to repeat verification. Both commands
build the production renderer and main processes first. Local macOS builds
use ad hoc signing. The app ID is `app.withthis.gethired`.

| Platform | CI output                                                            |
| -------- | -------------------------------------------------------------------- |
| macOS    | Apple Silicon and Intel DMGs and ZIPs with one macOS update manifest |
| Windows  | x64 NSIS installer and Windows update manifest                       |
| Linux    | x64 AppImage and Linux update manifest                               |

Set `GET_HIRED_MAC_ARCHS=both` on macOS for the same two-architecture
build and verification as CI. Keep the ZIPs, update manifests and block
maps alongside the installers. Windows uninstall preserves application data.

- [Desktop CI](.github/workflows/ci.yml) runs on branch pushes and pull
  requests. It runs `make validate` and the isolated Electron smoke checks
  against the built app on macOS.
- [Desktop packages](.github/workflows/package.yml) builds test installers
  on demand without release credentials. It verifies each manifest, launches
  the host app on macOS and Windows, and extracts the AppImage on Linux.
- [Desktop release](.github/workflows/release.yml) calls Desktop CI once
  for every push to `main`. If `apps/desktop/version.json` changed across
  the push, it compares the current and prior manifests. Both values
  must advance for a release.
  After validation and signed packaging, it creates the source tag, verifies
  uploaded assets in a draft and publishes automatically. Beta versions
  become prereleases. Only a newer stable build matching the current `main`
  manifest can replace Latest.

### Release setup

Configure the GitHub environments below. Restrict signing and release jobs
to protected `main` and require review before granting access to secrets.
The `preview` and `signing-ubuntu-24.04` environments require no credentials.

| Environment            | Actions secrets                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `signing-macos-15`     | `MAC_CERTIFICATE` (base64 Developer ID Application P12), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| `signing-windows-2025` | `WINDOWS_CERTIFICATE` (base64 Authenticode PFX), `WINDOWS_CERTIFICATE_PASSWORD`                                                                 |
| `release`              | `RELEASE_TOKEN` with contents write access for a separate public releases repository only                                                       |

The source repository is the default destination when public. For a private
source repository, set the repository variable `RELEASE_REPOSITORY` to the
public `owner/repo` used for downloads and configure `RELEASE_TOKEN`.
The updater reads public assets without a token. Review the release notes
for public distribution, particularly when using a separate repository.

The workflow requires macOS signing and notarization and Windows signing.
Run a signed install and upgrade with a test profile before promoting a new
release channel. Verify that settings, an existing profile, saved jobs and
website sessions survive the upgrade.

Rerun the failed workflow for the same commit after a transient failure.
A matching draft reuses files verified by size and SHA-256. Conflicting
source tags or draft identities stop the run. A retry leaves published
assets untouched. With a separate public repository, the source tag points
to the original commit and the public release references that commit and
build in its notes.

### Stable installer links

Use `https://github.com/<owner>/<repo>/releases/latest/download/<filename>`
with the public release repository and one of these names.

| Platform            | Filename                       |
| ------------------- | ------------------------------ |
| macOS Apple Silicon | `Get-Hired-macos-arm64.dmg`    |
| macOS Intel         | `Get-Hired-macos-x64.dmg`      |
| Windows x64         | `Get-Hired-windows-x64.exe`    |
| Linux x64           | `Get-Hired-linux-x64.AppImage` |

These copies contain the same bytes as the versioned installers. The updater
continues to use versioned files, block maps and channel manifests. Beta
releases omit the stable copies.
