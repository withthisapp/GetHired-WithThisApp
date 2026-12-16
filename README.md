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
Development rebuilds the desktop app and opens one window. Restart after edits.
See `make help` for available commands.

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

## AI settings

Choose **Settings** in the sidebar to save your own OpenAI API key (BYOK).
Get Hired uses GPT-6.2 Sol with medium reasoning effort for job analysis and
writing. GPT-6 Luna handles classification and ranking. Saving a key does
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

Open a recruiting site, then choose **Assistant** in the toolbar. The side
panel works with the current page. Switching pages or closing the panel
discards pending suggestions and drafts. Copy any work you want to retain.

### Form

- **My details** stores optional contact fields in `career.sqlite` without
  extra encryption. Clear a value and save to remove it.
  These fields are used locally and are not part of the model input.
- **Form** periodically checks for visible, empty inputs in the main frame.
  Standard labels and autocomplete hints use local rules. **Match fields**
  sends ambiguous labels and field types to Luna, excluding form values.
  A match below 90% confidence requires a manual answer.
- **Suggest option** sends a skills menu label and matching accepted tags
  from confirmed bullets to Luna. It can only suggest a matching option.
  Contact menus are matched against local option labels and values.
- **Draft answer** sends a career question and confirmed experience for
  ranking and writing. Review the supporting bullets and edit the answer.
  The app checks citations and numeric tokens but cannot verify every claim.
- **Fill field** writes only the reviewed value. The app checks the identity
  and current state of the field again before writing. Sites can save a
  value immediately on change. Review sensitive questions yourself. The
  assistant skips recognized eligibility, pay and demographic questions.
  Detection is heuristic. Custom controls, file uploads, checkboxes, radio
  buttons and embedded frames require manual entry.

### Job and resume

Use **Job & resume** to paste a job description or select **Use page text**.
The latter imports the selection or extracts page text locally. Check that
only the intended job description is present before choosing **Analyze job**.
Review quoted requirements, supporting bullets and questions about gaps.
**Copy draft** copies a tailored experience section using the original bullet
text. It does not produce a full formatted document.

The main process calls the [Decisions API](https://developers.openai.com/api/docs/guides/decisions)
with `gpt-6-luna` for classifications and evidence ranking. For writing and
analysis, up to 100 confirmed bullet texts and titles are considered by Luna.
Up to 20 ranked bullets and their role, organization and dates are passed to
`gpt-6.2-sol` through the Responses API with `store: false`. Source notes and
unconfirmed bullets are excluded. Check the text you supply for personal
or confidential information. Only use these features on trusted sites.

## Career profile

Open **Career profile** at the bottom of the sidebar.

### Import a resume

1. Choose **Import resume** and select a text PDF, DOCX, UTF-8 Markdown or TXT
   file (up to 10 MB, 20 PDF pages and 40,000 characters). Text extraction
   runs locally. Convert image-only scans to searchable text first.
2. Check the preview for reading order or missing content. Edit or remove
   sensitive information. Changes affect this import only.
3. Choose **Review locally** for labeled contacts, roles such as
   `Engineer | Example | 2021-08 – 2023-10`, bulleted lines and comma-separated
   skills. This route works offline without a key. Unrecognized lines may be skipped.
4. Alternatively, check the consent box and choose **Send to OpenAI for review**.
   This sends all preview text, including any remaining personal information,
   and page numbers to `https://api.openai.com/v1/responses` with `store: false`.
   The original file, path, filename and saved profile are excluded. Editing
   the text or choosing another file resets consent. Cancelling a request
   cannot recall text already sent and charges may still apply.

### Explore a folder

Choose **Career profile → Explore folder** to scan a folder and its subfolders
once. The system picker supplies read-only files. The app keeps no persistent
folder access. It ranks PDF, DOCX, Markdown and TXT documents by career-related
names and text. Hidden entries, temporary Word files and common build or
dependency directories are skipped. Each scan considers up to 32 matching files
and reads up to 40 MB. The single-file limits above still apply. Choose a
smaller folder if the scan stops before reaching a document.

Expand a preview to check or edit the extracted text. Choose files individually
or use **Select suggested** for new candidates. One batch accepts up to
8 files and 80,000 characters. **Review locally** recognizes structured text
offline, including consecutive role and company or degree and school lines.
Unreadable files and identical previews are skipped. A file that produces no
suggestions does not prevent other files from reaching review.

For **Discovery Agent**, review the batch list and remove sensitive text
from the selected previews. Check the consent box for this batch, then
choose **Send to OpenAI**. A new folder, a selection change, a text edit
or a submission clears consent. Retrying requires a new confirmation.

Discovery uses up to three billable requests to
`https://api.openai.com/v1/responses` with `store: false`. The agent can see
the selected preview text, including personal information, with numeric
document and page references. The app keeps filenames, filesystem paths,
original files, unselected documents and the saved profile out of requests.
Cancelling stops further work but cannot recall text already sent. New
suggestions join the current review only after extraction finishes.

After a confirmed import the app remembers a SHA-256 fingerprint of each
preview that contributed an accepted item in `operations.sqlite`. Matching
previews are marked **Previously imported** and remain available for manual
selection. Changes to the text allow a file to be suggested again.

### Profile review

The app keeps one pending review of up to 16 documents in `career.sqlite`.
It includes filenames relative to the chosen folder, suggested values and
source excerpts without extra encryption. **Add folder** appends documents
before you start selecting items. Each suggestion identifies its source
and PDF page where applicable. When documents disagree about a contact field,
choose one value. The app checks for duplicate bullets and conflicting dates
across documents and against the saved profile. **Review later**
keeps the suggestions available through **Review import** after a restart.
Selections reset when you leave the review. **Discard review** removes the
pending suggestions without changing your saved profile.

Check source excerpts, PDF page numbers, dates and tags before selecting
items. AI extraction checks quotes against the preview but can associate text
with the wrong role. Education uses the degree and school as an experience.
Exact matches reuse existing experiences. **Select all new** skips repeated
items, contact replacements and conflicting dates. Select a replacement
individually to overwrite a saved contact. A different date range creates
a separate experience. Standalone skills enter the tag library.

**Confirm & import** saves the selected items together and discards the rest.
Selected bullets and their tags become confirmed evidence immediately.
If the profile or contacts changed during review, reload and check again.

### Enter information manually

1. Save a role or project with its organization and optional dates.
2. Choose **Add bullet** and write one point in your own words. Add a source
   reference unless you are relying on your own recollection. References are
   text notes. The app does not read the files they describe.
3. Optionally add comma-separated tags. Use **Technology** for tools such as
   Redis, **Skill** for techniques such as performance optimization and
   **Competency** for behaviors such as teamwork. Each bullet can have several
   tags of any type.
4. Review the bullet and its source. Choose **Confirm bullet** if it is
   accurate. Use the status menu to flag a dispute or reject a bullet.
5. Open **Resume preview** to see confirmed bullets verbatim. **Filter by tag**
   finds matching bullets across experiences for a job or application question.
   **Review sources** returns to the corresponding experience.

Tags select evidence. They never become claims in the resume. Changing only
tags preserves the review status. Changing the bullet text or source clears
confirmation. Changing an experience clears confirmation for all its bullets.
Deleting an experience deletes its bullets.

### Tag library

Saving a bullet creates or reuses shared tags. Open **Tag library** to edit
a name, type, description or aliases across the profile. For example, give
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

On first access, SQLite migrates the old JSON record into `profile`,
`experiences`, `bullets`, `tags`, `bullet_tags` and `tag_aliases` in one
transaction. The app checks the imported records before removing the old
table. Earlier keywords appear under **Unclassified** in the library.
Assigning a type once updates all associated bullets. Older fixed categories
create no tags. Migration preserves the text, sources and reviews. Earlier
builds cannot read the new format.

## Browse jobs

On first launch, **Environment** offers shortcuts to [LinkedIn Jobs](https://www.linkedin.com/jobs/search),
Indeed and Glassdoor. Paste a job or application link and press Enter or choose
**Open** to open it in a new tab. The input accepts HTTPS URLs and adds HTTPS
to bare domains. It does not send text to a search engine or AI service.
Use the address bar to navigate within the current tab.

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
- Choose a tab to resume its page, including after visiting **Career profile**
  or **Settings**. Each tab keeps its own history and live form during the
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
| `L` | Select the address or the Environment link field. Escape discards address bar edits. |
| `R` | Reload the active page. |
| `\` | Collapse or expand the sidebar. |

With a tab button focused, use Up or Down to move focus, Enter to select,
Alt/Option + Up or Down to reorder, and Delete to close the tab.

## Workspace and checks

[Desktop](apps/desktop/src) assembles the browser packages in `main/`, exposes
the IPC bridge in `preload/` and renders the React interface in `renderer/`.
Vite builds the UI and esbuild bundles the main and preload scripts.

| Private workspace | Responsibility |
| --- | --- |
| [@get-hired/agent-assistant](packages-agent/assistant/src) | Application, Resume and Discovery agents, their tools and evidence checks. |
| [@get-hired/agent-runtime](packages-agent/runtime/src) | Task identity, model requests, request limits, cancellation, tool validation and usage reporting. |
| [@get-hired/agent-settings](packages-agent/settings/src) | BYOK validation, encrypted key storage and local AI usage accounting. |
| [@get-hired/browser-core](packages-browser/core/src) | Default site shortcuts, workspace state, commands and the desktop bridge contract. |
| [@get-hired/browser-environment](packages-browser/environment/src) | Desktop User-Agent setup before creating sessions or windows. |
| [@get-hired/browser-session](packages-browser/session/src) | The persistent `persist:applications` site partition. |
| [@get-hired/browser-navigation](packages-browser/navigation/src) | Tabs, sign-in popups, history, SQLite workspace preferences and HTTPS validation. |
| [@get-hired/browser-permissions](packages-browser/permissions/src) | Sandbox settings, permission decisions and download policy. |
| [@get-hired/career-profile](packages-career/profile/src) | Career records, validation, review rules and confirmed resume evidence. |
| [@get-hired/career-tags](packages-career/tags/src) | Tag types, name normalization and alias matching. |
| [@get-hired/career-storage](packages-career/storage/src) | Local SQLite storage and revision checks in the main process. |
| [@get-hired/ui-career](packages-ui/career/src) | Career profile editor, folder discovery, document parsing, import review and resume preview. |
| [@get-hired/ui-brand](packages-ui/brand/src) | Original domain wordmark for the sidebar and desktop icon. |
| [@get-hired/ui-theme](packages-ui/theme/src) | SudoUI theme, Get Hired colors, sizing and focus styles. |
| [@get-hired/ui-browser](packages-ui/browser/src) | Environment, site navigation, sidebar, address bar and page controls. |
| [@get-hired/ui-settings](packages-ui/settings/src) | OpenAI key management, model information and usage statistics. |
| [@get-hired/ui-workspace](packages-ui/workspace/src) | Browser layout, assistant panel and local workspace screens. |

The shared Agent Runtime grants each task a limited set of single-use tools.
The Application Agent inspects fields and reads job text locally. Only
**Fill field** grants a write, bound to the reviewed field and value. Model
requests cannot fill or submit a form. The Resume Agent receives the reviewed
job description or a question label and uses confirmed evidence. It validates
citations and assembles the experience section locally from up to eight
original bullets. It has no page or profile editing tools. Switching pages or
changing the profile revision invalidates a pending evidence task before it
can make another request or return a draft.

The main process runs model tasks with a two-minute deadline and a one-minute
timeout per request. Matching and single-resume import allow one request
each. Drafting and analysis allow two for ranking and generation. Folder
discovery can inspect numbered excerpts, search the approved previews for
literal terms and select documents by number. All calls share a task ID
and appear under **Explore folder** in AI usage. The main process checks
each proposed quote against its cited preview and page. Only the local
review handler commits approved selections.

The workspace measures the available page area. The desktop window validates
the IPC sender and positions the native web view below the toolbar and beside
the sidebar. The UI uses SudoUI buttons and native selects. Address
validation uses the Electron-free `@get-hired/browser-navigation/url` entry.
The browser, career and UI packages ship with the desktop version.

- `make compile` checks TypeScript. `make test` checks navigation boundaries,
  BYOK storage failures, career migrations, tag matches and resume evidence.
  Model tests use mocked HTTP responses.
  `make build` produces the unpackaged app under `apps/desktop/dist`.
- `make validate` runs those three checks and verifies the generated inventory,
  dependency ordering and headers without rewriting sources.
- `make smoke` builds and runs Playwright against Electron with an isolated
  temporary profile and simulated HTTPS pages. It checks Environment shortcuts,
  external navigation, tab switching and reordering, page isolation,
  notification denial, User-Agent consistency, sidebar resizing, address focus,
  draft retention, popup return, field revalidation, career review, contact migration,
  BYOK settings, resume consent, saved reviews, usage statistics and restart persistence. It uses a synthetic key and can trigger an OS key store prompt.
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
  The pnpm pin is maintained manually. There are no Actions workflows.
  `update-self` and `update-actions` fail explicitly.

## Desktop versions

The private [desktop manifest](apps/desktop/package.json) owns the version.
Include changes to shared browser behavior in the desktop changeset.
Create a note with `make changeset` or supply a summary and bump directly.

```sh
make changeset TARGET=apps/desktop BUMP=minor SUMMARY="Describe the user-visible change."
make version-dry-run
```

The default bump is patch. The read-only preview lists pending changesets and
the resulting version. When preparing a release, `make version-packages`
applies Changesets, writes the desktop changelog and consumes the notes.
With no notes it leaves versions unchanged. Run it from a full checkout.
These commands do not commit, tag or publish the app.
