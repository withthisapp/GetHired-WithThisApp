# Get Hired

Get Hired is a desktop browser for checking job application flows on LinkedIn,
Indeed, Workday, Greenhouse, Lever and Ashby. This prototype supports manual
testing. It does not automate applications or send data to an AI service.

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

## Browser profile

The app uses one persistent profile for the six sites. Pages and popups share a
desktop User-Agent derived from the host platform and bundled Chromium major
version. Chromium supplies client hints, languages and time zone. Some identity
providers may still restrict sign-in from an embedded browser.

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
the local UI. The UI stores only manual ratings in local storage.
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
| [@get-hired/browser-core](packages-browser/core/src) | Site registry, page state, commands and the desktop bridge contract. |
| [@get-hired/browser-environment](packages-browser/environment/src) | Desktop User-Agent setup before creating sessions or windows. |
| [@get-hired/browser-session](packages-browser/session/src) | The persistent `persist:applications` site partition. |
| [@get-hired/browser-navigation](packages-browser/navigation/src) | Site views, popup stacks, history, navigation state and HTTPS validation. |
| [@get-hired/browser-permissions](packages-browser/permissions/src) | Sandbox settings, permission decisions and download policy. |
| [@get-hired/ui-theme](packages-ui/theme/src) | SudoUI theme, Get Hired colors, sizing and focus styles. |
| [@get-hired/ui-browser](packages-ui/browser/src) | Site navigation, sidebar toggle, address bar and page controls. |
| [@get-hired/ui-workspace](packages-ui/workspace/src) | Layout, compatibility overview, manual ratings and CSV export. |

The workspace measures the available page area. The desktop window validates
the IPC sender and positions the native web view below the toolbar and beside
the sidebar. The UI uses SudoUI buttons, native selects and tooltips. Address
validation uses the Electron-free `@get-hired/browser-navigation/url` entry.
The browser and UI packages ship with the desktop version.

- `make compile` checks TypeScript. `make test` checks navigation boundaries.
  `make build` produces the unpackaged app under `apps/desktop/dist`.
- `make validate` runs those three checks and verifies the generated inventory,
  dependency ordering and headers without rewriting sources.
- `make smoke` builds and runs Playwright against Electron with an isolated
  temporary profile and simulated HTTPS pages. It checks page isolation,
  notification denial, User-Agent consistency, sidebar resizing, address focus,
  draft retention, popup return and restart persistence.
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
