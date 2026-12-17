# Get Hired

Get Hired is a desktop browser for finding jobs on LinkedIn and following
application links to employer sites. Keep a local career profile and use your
own OpenAI key for optional resume extraction, field matching, job analysis and answer drafts.
The assistant never submits applications.

## Run locally

Use Node.js 24.17.0 and pnpm 12.3.4 from the repository root.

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

## About and updates

Open **Settings → About & updates** to see the installed version and build number. Release
builds check GitHub Releases at startup unless you turn off automatic
checks. Choose **Stable** for public releases or **Beta** to include
preview releases. Switching back waits for a newer stable version.
Select **Check for updates** to refresh manually.

The sidebar flags an available update. Review the notes, choose **Download
update** and check the progress in Settings. Finish or cancel queued and
running tasks, save your work on the site and confirm **Restart & install**.
Closing the app alone does not install a downloaded update. Development,
local packages and manual CI previews do not check the release feed.

Before installation and on first launch of a different packaged version,
the desktop checks existing databases and rehearses versioned migrations
on disposable copies. The newest complete SQLite snapshot replaces the
previous one under `update-backups` in the production profile. It includes
career, operations, preferences and account databases when present. Protect
it like the original profile. Deleted records can remain in that snapshot
until the next successful backup. Browser sessions and `openai.enc` remain
in place, outside the snapshot. If the check fails, close the app, keep
the original files and backup together, and check disk space and permissions
before retrying. Avoid opening upgraded data in an older version.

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
Choose **Fill registration**, review the website's terms and submit the
registration yourself. Change a rejected password in **Settings → Accounts**.
Complete codes, verification, third-party login and unsupported forms directly
on the site. The assistant resumes when it recognizes the application.

**Fill sign-in** fills empty controls for your review. Automatic sign-in is
off by default. Enabling it can immediately submit a recognized login, even
with the panel closed. It requires a focused app, the active HTTPS document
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
to the HTTPS origin and, on recognized shared sites, a tenant path. Passwords
are never read from remote pages or returned by the account list. Login
assistance runs separately from agent tools. It sends no credentials to AI.

## AI settings

Choose **Settings** in the sidebar to save your own OpenAI API key (BYOK).
Get Hired uses GPT-6.2 Sol with medium reasoning effort for agent tools,
job analysis and writing. GPT-6 Luna handles classification and ranking. Saving a key does
not contact OpenAI. Assistant requests use your OpenAI account and may incur
charges. Access to both models and the Decisions API is required for the
full workflow.

- Use **Save key** to save the first key and **Replace key** to change it.
  Keys from earlier builds remain usable. Any previous model selection is
  ignored and discarded on the next key replacement.
- **Remove key** clears the local key after confirmation.
  It does not revoke the key with OpenAI.
- The desktop main process encrypts the key using Electron
  [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)
  and writes `openai.enc` under Electron's `userData` directory. The settings
  bridge returns only the status. Job sites have no access to it.
- If secure storage is unavailable, saving is disabled. Unlock the system key
  store and retry. If the file cannot be decrypted, retry or remove it before
  configuring another key. Career data and browser sessions are separate.

### AI usage

Open **Settings → AI usage** to see requests by feature and model for today,
the last 7 or 30 calendar days (local time), or all time. The default is 30 days.
Counts cover all keys used on this device since tracking began. Ranking and
generation count separately. Local matches make no API request.

The main process writes the agent, task ID, request time, duration, model, endpoint, feature,
result, HTTP status, reported token counts and estimated USD cost to
`operations.sqlite` in Electron's `userData` directory. It stores no key,
prompt, response text or contact details in that database. Removing a key
leaves usage history intact. A recording failure does not block the assistant.

Estimates use [standard short-context prices](https://developers.openai.com/api/docs/pricing)
at recording time, including default 30-minute cache writes. The
[Decisions API](https://developers.openai.com/api/docs/guides/decisions)
charges for input only. Cached reads and writes are included in input and
reasoning is included in output. Requests without usable token counts still
count toward requests. Check your OpenAI account for actual charges.

## Application assistant

The toolbar follows the current task. Open **Prepare resume** or **Resume
ready** for the posting, measured page count, resume preview, requirements
and work history. **Review & fill** opens the application step, including
a recognized dialog over a job posting. On other sites open **Assistant**
and choose **Review form** or **Job & resume** manually. **Applied** reflects
a confirmation on the page. Verify it on the site.

The panel starts closed. Each tab keeps its own toggle state. Closing it
preserves unsent edits, answer save choices, field matches and job text
in memory for the same document and URL. Replaced controls are checked
again. A new document, tab closure or restart can discard drafts. On narrow windows the panel covers the
right edge of the site. Close it to reveal the full page.

A selected job follows application and sign-in steps, including a new tab
opened from the job. Entering a new address starts a separate workflow.
Detection uses visible controls, headings and actions in the main frame.
It can miss custom controls, embedded frames and localized page layouts.
Check the job selection before filling and choose another package if needed.

### Resume preferences and automatic preparation

In **Career profile → Resume preferences**, choose the preferred length,
template, paper and layout optimization for new resumes. Existing versions
keep their own settings. Save the preferences to apply them.

**Prepare applications automatically** is off by default. Enabling it allows
Get Hired to send detected job descriptions and confirmed evidence to OpenAI
on loaded tabs, even when another tab is active or the panel is closed. Each new analysis can cost
up to four requests. Detection checks the visible title and description on
supported layouts on LinkedIn, Indeed, Greenhouse, Workday, Lever, Ashby and
SmartRecruiters. It waits for a stable posting and skips forms. The automatic
reader excludes contact fields, field values and unrelated page text. Detection
is heuristic. Check the job and use manual analysis for other layouts. The
toolbar indicates preparation, readiness or a need for review.

The app stores the site host, job text with basic phone and email masking,
resume selection, evidence and drafted answers in `career.sqlite`. Reopening
the same description on that host reuses the saved result. Profile revisions
invalidate generated materials and answers. The description stays available
for a new analysis. **Delete job materials** removes the posting and its
package. Saved copies in Resumes remain independent.

### Background tasks

Open **Background tasks** in the sidebar to see running and queued work,
recent results and request counts. The tab icons indicate waiting, running,
completed or failed preparation. A restored tab waits until you open it.
The reader samples each loaded supported page independently, skips sign-in
popup stacks and requires two matching observations before enqueuing a job.
It considers up to three distinct postings per page navigation.

Once captured, a job can finish after you change screens or close its tab.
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

### Application preferences

When a field has no answer, enter it in **Review form**. The default is
**Use once**. For a recognized contact field, choose **Update My details**
to change that contact value. For other supported questions choose **Across
jobs** or, with a prepared job selected, **This job only**. Recognized
employer-specific questions can only be saved for the selected job.
Choose **Save & fill** to save after a successful field write. Filling
directly on the website never teaches the assistant an answer.

**Career profile → Application preferences** lists the questions, saved
answers and scopes. Edit or remove an answer there. Saving again for the
same question and scope replaces it. Deleting job materials also removes
answers saved only for that job. This is separate from the generated draft
cache. Changes here do not invalidate resume evidence.

The local matcher ignores differences in capitalization, spacing and
trailing question marks. It prefers the selected job's answer over a shared
answer. Review each suggestion against its original question and fill it
individually. Batch filling skips these suggestions and pending saves.
Dropdown suggestions require a unique matching option. Recognized pay and
work authorization questions require individual confirmation every time,
including when saved. They use exact local matching only. Demographic,
voluntary disclosure and declaration fields remain manual.

Saved answers and labels are stored in `application_answers` in
`career.sqlite` without extra encryption. Only save information you want
to keep in local profile backups. Matching does not send answer values
to AI. Choosing **Match fields** can send the labels of up to 20 recently
saved, eligible shared questions to match different wording. Job-specific
and sensitive saved questions are excluded. Confirm each suggested match.

### Form

- **My details** stores optional contact fields in `career.sqlite` without
  extra encryption. Clear a value and save to remove it.
  These fields are used locally and are not part of the model input.
- **Review form** periodically checks for visible, empty inputs in the main frame.
  Standard labels and autocomplete hints use local rules. **Match fields**
  sends ambiguous labels, field types and eligible saved question labels to Luna, excluding form values.
  Sol reviews suggestions with at least 90% confidence and can check the
  surrounding labels in that batch. It can keep or drop a suggestion.
  Missing preferences prompt you to supply an answer. Other uncertain
  fields require a manual answer.
- **Suggest option** sends a skills menu label and matching accepted tags
  from confirmed bullets to Luna. Sol can compare the matching skill names
  before accepting or rejecting Luna's suggestion. Only a displayed option
  with at least 90% confidence can be suggested.
  Contact menus are matched against local option labels and values.
- **Draft answer** uses the selected job if available and reuses an answer
  for the same question on that job. It sends new questions with the job
  context and confirmed experience for ranking and writing. Review the
  supporting bullets and edit the answer.
  The app checks citations and numeric tokens but cannot verify every claim.
- Work history includes all jobs, even when the resume omits them. Confirmed
  statements are prioritized per role using the job ranking, citations and
  matched terms. Descriptions use whole statements that fit the field.
  The form can also use education, projects and relevant skills. Check the
  profile record selected for each row, especially on partially filled forms.
- Use **Add rows** for missing history entries where the site exposes a
  recognized add button. The assistant verifies one new row after each click.
  Review or clear suggested values before choosing **Fill application** to
  write the ready fields on this step. The batch stops at a changed field.
  Continue to the next step and submit on the site yourself.
- **Fill field** writes only the reviewed value. The app checks the identity
  and current state of the field again before writing. Sites can save a
  value immediately on change. Review sensitive questions yourself. The
  assistant excludes protected fields from AI matching and batch filling.
  Detection is heuristic. Custom controls, file uploads, checkboxes, radio
  buttons and embedded frames require manual entry.

### Job and resume

Use **Job & resume** to paste a job description or select **Use page text**.
The latter imports the selection or extracts page text locally. Check that
only the intended job description is present before choosing **Analyze job**.
Review quoted requirements, supporting bullets and questions about gaps.
Use **Preview** or **Save PDF** directly from the job. Under **Resume text**,
**Copy draft** copies work and project sections using the original bullet
text. Choose **Edit tailored resume** to open an unsaved version with those
highlights and their owners. The app adds education and certificates and
selects skills locally using the job text, aliases and accepted tags.
Review the selection before saving or exporting. No profile edits are made.

The main process calls the [Decisions API](https://developers.openai.com/api/docs/guides/decisions)
with `gpt-6-luna` for classifications and evidence ranking. For writing and
analysis, up to 100 confirmed bullet texts and titles are considered by Luna.
Sol receives the top four bullets with their roles, organizations, dates and
star preferences.
It can search the remaining ranked evidence twice, retrieving up to eight
more bullets each time. Only evidence it has seen can be cited. Requests
use the Responses API with `store: false`. Source notes and
unconfirmed bullets are excluded. Check the text you supply for personal
or confidential information. Only use these features on trusted sites.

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
**Send** to start chatting with OpenAI. You can open a link from the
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

**Send** shares the message and up to five previous exchanges, including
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
three projects, four education entries and four certificates in profile
order, up to two confirmed highlights per job or project, and grouped
skills. Select other highlights, summaries and coursework as needed.
Choose contact fields from **My details** and use the arrows to change order
within sections. Use **Save version** or **Save a copy** to keep a selection.

The live HTML preview updates as you edit. Zoom in to check text or choose
**Fit page**. In **Design**, choose Classic, Modern or Compact and customize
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
Review proposed cuts, shorter wording, template and section order individually.
The app measures the checked changes locally. **Apply selected** changes only
this draft. **Restore original wording** restores selected highlights from the
profile. See **Settings → AI usage → Resume layout** for request totals.

Saved versions in `career.sqlite` keep IDs, ordering, design and any approved
wording overrides. They use current contact and profile values. Reopening
drops removed entries and unconfirmed highlights. Wording overrides expire
when the underlying highlight loses its original confirmation. Export a file
to keep a fixed record of what you sent.

**PDF proof** displays the locally rendered PDF before export. **Export PDF**
uses the same layout. **Export DOCX** creates editable paragraphs with page
breaks. Word can reflow text when fonts or paragraph metrics differ.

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

SQLite upgrades earlier JSON and relational profiles in one transaction.
`work_experiences`, `projects`, `education` and `certifications` store separate
entry types. Each row in `highlights` belongs to one job or one project.
`highlight_tags` links it to the shared tag library. Older entries without
an organization become projects. Others start as work because older records
do not indicate the section. Change the **Section** field when editing the record.
The app validates the migrated profile and foreign keys before committing. Earlier keywords appear under **Unclassified** in the library.
Assigning a type once updates all associated bullets. Older fixed categories
create no tags. Migration preserves the text, sources and reviews. Earlier
builds cannot read the new format.

## Browse jobs

On first launch, **Environment** offers shortcuts to [LinkedIn Jobs](https://www.linkedin.com/jobs/search),
Indeed and Glassdoor. Paste a job or application link and press Enter or choose
**Open** to open it in a new tab. The input accepts HTTPS URLs and adds HTTPS
to bare domains. Messages go to [Profile Agent](#chat-with-profile-agent)
when you press Enter or choose **Send**. Check the action before submitting.
Unsupported links and malformed addresses detected by the app stay local.
The address bar on an open site only navigates within the current tab.

Drag a shortcut onto another card to move it to that position. Choose
**Manage shortcuts** to add an HTTPS address and an optional name. A blank
name uses the hostname. Use the pencil to edit a name or address, then choose
**Save changes** to keep the shortcut in place or **Cancel** to discard edits.
Drag rows or use the arrows to reorder them. The trash button removes a
shortcut. Changes are saved as you make them, even if you remove every
shortcut. Choose **Done** to return to the cards. Save only links you want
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

| Key | Action |
| --- | --- |
| `T` | Show Environment to open a new tab. |
| `W` | Close the current popup or tab while browsing. |
| `1` through `8` | Select a tab by position. |
| `9` | Select the last tab. |
| `L` | Select the address or the shared Environment input. Escape discards address bar edits. |
| `R` | Reload the active page. |
| `\` | Collapse or expand the sidebar. |

With a tab button focused, use Up or Down to move focus, Enter to select,
Alt/Option + Up or Down to reorder, and Delete to close the tab.

## Workspace and checks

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
sign-in page or job posting can preload the relevant panel code without
opening it. PDF parsing and rendering load only when requested.

The [IPC modules](apps/desktop/src/main/ipc) share a main-frame check and
window cleanup. The [page observer](apps/desktop/src/main/observer.ts)
shares a document snapshot across the toolbar, form review and background
job preparation. DOM changes invalidate the snapshot, with periodic
refreshes for changes the observer misses. Writes inspect the live control
again. Sign-in follows a separate site-specific opt-in.

| Private workspace | Responsibility |
| --- | --- |
| [@get-hired/agent-assistant](packages-agent/assistant/src) | Application, Resume, Profile and Discovery agents, their tools and evidence checks. |
| [@get-hired/agent-runtime](packages-agent/runtime/src) | Task identity, model requests, request limits, cancellation, tool validation and usage reporting. |
| [@get-hired/agent-settings](packages-agent/settings/src) | BYOK validation, encrypted key storage and local AI usage accounting. |
| [@get-hired/browser-core](packages-browser/core/src) | Default site shortcuts, workspace state, commands and the desktop bridge contract. |
| [@get-hired/browser-environment](packages-browser/environment/src) | Desktop User-Agent setup before creating sessions or windows. |
| [@get-hired/browser-session](packages-browser/session/src) | The persistent `persist:applications` site partition. |
| [@get-hired/browser-navigation](packages-browser/navigation/src) | Tabs, sign-in popups, history, SQLite workspace preferences and HTTPS validation. |
| [@get-hired/browser-permissions](packages-browser/permissions/src) | Sandbox settings, permission decisions and download policy. |
| [@get-hired/career-application](packages-career/application/src) | Job materials, history ordering, field matching, answer reuse and write permissions. |
| [@get-hired/career-profile](packages-career/profile/src) | Career records, validation, review rules and confirmed resume evidence. |
| [@get-hired/career-tags](packages-career/tags/src) | Tag types, name normalization and alias matching. |
| [@get-hired/career-storage](packages-career/storage/src) | Local SQLite storage and revision checks in the main process. |
| [@get-hired/release](packages-tools/release/src) | Product versions, quarterly release history and recovery of interrupted version changes. |
| [@get-hired/ui-career](packages-ui/career/src) | Career profile editor, folder discovery, document parsing, import review and resume preview. |
| [@get-hired/ui-brand](packages-ui/brand/src) | Original domain wordmark for the sidebar and desktop icon. |
| [@get-hired/ui-theme](packages-ui/theme/src) | SudoUI theme, Get Hired colors, sizing and focus styles. |
| [@get-hired/ui-browser](packages-ui/browser/src) | Environment, site navigation, sidebar, address bar and page controls. |
| [@get-hired/ui-settings](packages-ui/settings/src) | OpenAI key management, model information and usage statistics. |
| [@get-hired/ui-workspace](packages-ui/workspace/src) | Browser layout, assistant panel and local workspace screens. |

The shared Agent Runtime limits each task to its own tools.
The Profile Agent inspects a snapshot for questions and can suggest
independently reviewable changes across multiple records. The model has no write tools. The career update
transaction checks the revision again when you approve an answer or chat suggestion.
The Application Agent inspects fields and reads job text locally. Explicit
row additions and field writes use local tools bound to the reviewed button
or field and value. Model requests cannot fill or submit a form. The Resume
Agent receives the detected or reviewed job description or a question label and uses confirmed evidence. It validates
citations and assembles work and project sections locally from up to eight
original bullets. It has no page or profile editing tools. Job preparation and
job-specific answers can run from captured inputs without a live page.
A profile revision change invalidates pending work based on older evidence.

All four agents use the shared sequential Pi Agent Core loop. Each loop
exposes only the read tools allowed for that action and a single tool to
return a structured result. The last turn is reserved for that result.
When no further evidence is available, Sol gets one turn. Local rules still
handle standard fields, profile checks, citations and resume formatting.

| Action | Maximum OpenAI requests per action |
| --- | --- |
| Match fields or suggest an option | 1 Luna classification and 2 Sol turns |
| Prepare automatically, analyze a job or draft an answer | 1 Luna ranking and 3 Sol turns |
| Suggest shorter resume content | 1 Sol turn |
| Profile chat message | 3 Sol turns |
| Check selected profile bullets | 3 Sol turns |
| Explore folder | 12 Sol turns |
| Import one resume | 1 direct extraction request |

Each model request has a one-minute timeout. Tasks other than folder discovery
have a two-minute deadline. Ranking or classification and subsequent turns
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
  BYOK storage failures, folder scope, structured imports, career migrations,
  tag matches, resume evidence, release recovery and publishing retries.
  Model tests use mocked HTTP responses.
  `make build` produces the unpackaged app under `apps/desktop/dist`.
- `make validate` runs those three checks, previews the next release and verifies
  the generated inventory,
  dependency ordering and headers without rewriting sources.
- `make smoke` builds and runs Playwright against Electron with an isolated
  temporary profile and simulated HTTPS pages. It checks Environment shortcuts,
  external navigation, tab switching and reordering, page isolation,
  notification denial, User-Agent consistency, sidebar resizing, address focus,
  draft retention, popup return, field revalidation, career review, contact migration,
  BYOK settings, resume consent, saved reviews, usage statistics and restart persistence. It uses a synthetic key and requests a mock keychain on macOS.
  It needs a graphical desktop. Real site checks are separate.

## Maintenance

`make organize` sorts dependency keys and workspace entries, refreshes the
[cloc inventory](config/cloc-includes.txt) and generates source headers with
the author `GetHired Contributers`. Use `ARGS=--dry-run` for a preview.
Individual targets include `sort-dependencies`, `sort-workspace`, `sort-all`
(or `sort`), `refresh-cloc` and `comment`. `make cloc` also requires the cloc CLI.

- `make depcheck` reports outdated packages. The workspace uses a one-day
  minimum release age and leaves TypeScript updates for manual review.
- `make update-all` runs `update-dependencies`, including eligible major releases.
- `make ud` updates within constraints and deduplicates the lockfile.
  `make iud` installs with a writable lockfile first, then runs `ud`.
- Use `make -n` to inspect recipes. Update targets accept `ARGS=--dry-run`
  to print their script, without resolving candidate releases.
  Review the pnpm version and pinned GitHub Actions revisions manually.
  `update-self` and `update-actions` fail explicitly.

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

| Platform | CI output |
| --- | --- |
| macOS | Apple Silicon and Intel DMGs and ZIPs with one macOS update manifest |
| Windows | x64 NSIS installer and Windows update manifest |
| Linux | x64 AppImage and Linux update manifest |

Set `GET_HIRED_MAC_ARCHS=both` on macOS for the same two-architecture
build and verification as CI. Keep the ZIPs, update manifests and block
maps alongside the installers. Windows uninstall preserves application data.

- [Desktop CI](.github/workflows/ci.yml) runs on branch pushes and pull
  requests. It runs `make validate` and then the isolated Electron smoke
  scenarios against the built app on macOS.
- [Desktop packages](.github/workflows/package.yml) builds test installers
  on demand without release credentials. It verifies each manifest, launches
  the host app on macOS and Windows, and extracts the AppImage on Linux.
- [Desktop release](.github/workflows/release.yml) runs when a push to
  `main` changes `apps/desktop/version.json`. It skips the initial migration
  at the same version and build. Both values must advance for a release.
  After validation and signed packaging, it creates the source tag, verifies
  uploaded assets in a draft and publishes automatically. Beta versions
  become prereleases. Only a newer stable build matching the current `main`
  manifest can replace Latest.

### Release setup

Configure the GitHub environments below. Restrict signing and release jobs
to protected `main` and require review before granting access to secrets.
The `preview` and `signing-ubuntu-24.04` environments require no credentials.

| Environment | Actions secrets |
| --- | --- |
| `signing-macos-15` | `MAC_CERTIFICATE` (base64 Developer ID Application P12), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| `signing-windows-2025` | `WINDOWS_CERTIFICATE` (base64 Authenticode PFX), `WINDOWS_CERTIFICATE_PASSWORD` |
| `release` | `RELEASE_TOKEN` with contents write access for a separate public releases repository only |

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

| Platform | Filename |
| --- | --- |
| macOS Apple Silicon | `Get-Hired-macos-arm64.dmg` |
| macOS Intel | `Get-Hired-macos-x64.dmg` |
| Windows x64 | `Get-Hired-windows-x64.exe` |
| Linux x64 | `Get-Hired-linux-x64.AppImage` |

These copies contain the same bytes as the versioned installers. The updater
continues to use versioned files, block maps and channel manifests. Beta
releases omit the stable copies.
