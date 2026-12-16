# Get Hired

Get Hired is a desktop browser for checking job application flows on LinkedIn,
Indeed, Workday, Greenhouse, Lever and Ashby. Use it to test sites manually and
build a career profile. The optional assistant uses your OpenAI key for
field matching, job analysis and answer drafts. It never submits applications.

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

The app uses one persistent profile for the six sites. Pages and popups share a
desktop User-Agent derived from the host platform and bundled Chromium major
version. Chromium supplies client hints, languages and time zone. Some identity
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

## Application assistant

Open a recruiting site, then choose **Assistant** in the toolbar. The side
panel works with the current page. Switching pages or closing the panel
discards pending suggestions and drafts. Copy any work you want to retain.

### Form

- **My details** stores optional contact fields in the local shell's browser
  storage without extra encryption. Clear a value and save to remove it.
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
website storage and the compatibility CSV. See the assistant section for
the information sent to OpenAI when you request help.

On first access, SQLite migrates the old JSON record into `profile`,
`experiences`, `bullets`, `tags`, `bullet_tags` and `tag_aliases` in one
transaction. The app checks the imported records before removing the old
table. Earlier keywords appear under **Unclassified** in the library.
Assigning a type once updates all associated bullets. Older fixed categories
create no tags. Migration preserves the text, sources and reviews. Earlier
builds cannot read the new format.

## Check a site

Use a test account and synthetic documents. A site may save fields or upload a
file immediately. Stop before submitting an application.

1. Choose a site. For hosted application platforms, the second line in the
   overview identifies the example employer. Paste a different HTTPS job URL
   into that site's address bar if needed. Results belong to the selected site.
2. Check the final address and the page itself. HTTP 200 can still show a login
   wall or a challenge. Use **Close popup** to return to the previous page.
3. Record each result in the sidebar or overview. Choose **Blocked** for an
   obstacle such as a challenge and **N/A** when the flow lacks that step.
4. Choose **Export CSV** to save the results, default entry URLs and engine
   versions. The export excludes visited URLs, form contents and cookies.

| Check | What to confirm |
| --- | --- |
| Sign-in | The site recognizes the test account after authentication. |
| Redirects | The job opens the expected application, including any popup or cross-site handoff. |
| Forms | Sample answers survive validation and navigation between steps. |
| Upload | The form accepts a dummy PDF and shows the intended file. |
| Session | Quit, reopen the browser and return to the same site to check sign-in persistence. |

Switching sites keeps their live pages in memory. Quitting closes those pages.
Site cookies and storage use a persistent Electron partition separate from
the local UI. The UI saves manual ratings in local storage.
Test accounts can remain signed in. Sign out on each site when finished.

Remote views have no application preload or Node access. The prototype blocks
permission requests, site downloads and non-HTTPS navigation. A popup may
start at a blank page.
Use this development build only on trusted recruiting sites.

## Desktop controls

The interface follows the system color scheme. Collapse the sidebar to give
the page more space. Expand it to record checks. Use Command on macOS or Ctrl
on other platforms with these keys, even when the page has focus.

| Key | Action |
| --- | --- |
| `1` through `6` | Open the corresponding site in sidebar order. |
| `L` | Select the current address. Press Escape to discard edits. |
| `R` | Reload the active page. |
| `\` | Collapse or expand the sidebar. |

## Workspace and checks

[Desktop](apps/desktop/src) assembles the browser packages in `main/`, exposes
the IPC bridge in `preload/` and renders the React interface in `renderer/`.
Vite builds the UI and esbuild bundles the main and preload scripts.

| Private workspace | Responsibility |
| --- | --- |
| [@get-hired/agent-assistant](packages-agent/assistant/src) | Local field matching, Decisions and Responses calls, evidence checks and assistant commands. |
| [@get-hired/agent-settings](packages-agent/settings/src) | BYOK settings contract, validation and encrypted local persistence. |
| [@get-hired/browser-core](packages-browser/core/src) | Site registry, page state, commands and the desktop bridge contract. |
| [@get-hired/browser-environment](packages-browser/environment/src) | Desktop User-Agent setup before creating sessions or windows. |
| [@get-hired/browser-session](packages-browser/session/src) | The persistent `persist:applications` site partition. |
| [@get-hired/browser-navigation](packages-browser/navigation/src) | Site views, popup stacks, history, navigation state and HTTPS validation. |
| [@get-hired/browser-permissions](packages-browser/permissions/src) | Sandbox settings, permission decisions and download policy. |
| [@get-hired/career-profile](packages-career/profile/src) | Career records, validation, review rules and confirmed resume evidence. |
| [@get-hired/career-tags](packages-career/tags/src) | Tag types, name normalization and alias matching. |
| [@get-hired/career-storage](packages-career/storage/src) | Local SQLite storage and revision checks in the main process. |
| [@get-hired/ui-career](packages-ui/career/src) | Career profile editor, source review and resume preview. |
| [@get-hired/ui-brand](packages-ui/brand/src) | Original domain wordmark for the sidebar and desktop icon. |
| [@get-hired/ui-theme](packages-ui/theme/src) | SudoUI theme, Get Hired colors, sizing and focus styles. |
| [@get-hired/ui-browser](packages-ui/browser/src) | Site navigation, sidebar toggle, address bar and page controls. |
| [@get-hired/ui-settings](packages-ui/settings/src) | OpenAI key management and a read-only model notice. |
| [@get-hired/ui-workspace](packages-ui/workspace/src) | Layout, assistant panel, compatibility overview, manual ratings and CSV export. |

The workspace measures the available page area. The desktop window validates
the IPC sender and positions the native web view below the toolbar and beside
the sidebar. The UI uses SudoUI buttons, native selects and tooltips. Address
validation uses the Electron-free `@get-hired/browser-navigation/url` entry.
The browser, career and UI packages ship with the desktop version.

- `make compile` checks TypeScript. `make test` checks navigation boundaries,
  BYOK storage failures, career migrations, tag matches and resume evidence.
  Model tests use mocked HTTP responses.
  `make build` produces the unpackaged app under `apps/desktop/dist`.
- `make validate` runs those three checks and verifies the generated inventory,
  dependency ordering and headers without rewriting sources.
- `make smoke` builds and runs Playwright against Electron with an isolated
  temporary profile and simulated HTTPS pages. It checks page isolation,
  notification denial, User-Agent consistency, sidebar resizing, address focus,
  draft retention, popup return, field revalidation, career review, BYOK settings and restart
  persistence. It uses a synthetic key and can trigger an OS key store prompt.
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
