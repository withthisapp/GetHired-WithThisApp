# Application control benchmark

Run `make benchmark` from the repository root on a desktop with key storage.
After a build, `node scripts/testing/smoke.ts --benchmark` reuses the built app.
Desktop CI runs the latter offline. The temporary Electron profile is removed
on exit. The report remains in `test-results/control-benchmark.json`.

## Reading the report

[Snapshots](snapshots.json) record the public URL, date, Chromium version and
a reduced blank DOM for each sample. [Samples](samples.ts) declares reviewed
selectors, labels, required flags and expected outcomes. Four excerpts each
from Greenhouse, Lever and Ashby cover 54 answerable controls, including 41
required fields. Nine controls must stay unchanged, including Workday's public
language picker. That navigation check contributes no form or field successes.

| Additional samples | Interaction under test |
| --- | --- |
| TenBerke and Trace3 | Abbreviated university and degree names, graduation month and year, and a prefix search that needs a shorter query before the campus appears |
| CGS and Nuvacore | Destination menus, delayed location suggestions with hidden IDs, and abstention on compensation and voluntary disclosure |
| Chainlink Labs and Trust Wallet | Search suggestions in different orders, several independent Yes/No groups, visa questions and a nonstandard phone label |

The runner opens intercepted URLs in the same isolated browser partition as
the smoke suite. [Replay](replay.ts) supplies scripted asynchronous options,
selection events and hidden IDs. No site script or live search provider runs.
The test uses synthetic contact details and an education record, runs one
production autofill batch per excerpt over desktop IPC, and scans again.
It excludes job preparation, documents, multi-step navigation and submission.
The new search delays, prefix filtering and option data are scripted. The
public pages supply the blank structure, labels and static select options.

- **Fill rate** divides correct, verified writes by all answerable fields,
  including undetected and skipped controls. Required fill rate uses the same
  rule on required targets. Verification rate uses only attempted writes.
- **Form success** requires all answerable fields in an excerpt to pass, with
  protected controls unchanged and zero submissions. A search query alone
  never qualifies. Lever must also have the matching hidden selection ID.
- **Luna usage** counts decision requests attributed to each assistant action.
  A batch can cover multiple controls. The report groups costs by form and
  platform, and success rates by control kind. The comparison uses the net
  increase in verified fields over local mode. Ratios with an empty or
  nonpositive denominator are unavailable.
- **Field changes** in `comparison.gained` and `comparison.lost` use the
  sample ID and field key, so equal totals can still reveal a regression.
  `additionalVerified` is gains minus losses. The overall cost per additional
  field uses the full assisted cost and this net increase.
- **Calls** in each assisted row list the offered decision codes returned,
  confidence, review reasons and metered usage. A call's `verified` lists
  fields with an accepted classification, reuse or recovery decision and a
  verified final value. Only the last such call for a field absent from the
  local successes gets credit in `gained`. Its unit cost uses that call's
  cost and credited count. A plan alone receives no field credit. Unlinked
  gains remain in `comparison.unattributed`. This describes associations in
  a paired replay and cannot establish that any one call caused a gain.
  Reports use sample keys and omit live field IDs, answers and search terms.
- **Local** runs without a key. **Mock** uses deterministic semantic choices
  at the model boundary. It tests wiring, recovery and request volume. It
  provides no model-quality or dollar estimate. Interpret results only for
  the selected controls and simulated interactions.

[Baseline](baseline.json) lists the permitted misses and maximum Luna requests
per offline sample. Wrong or residual values, lost controls, protection failures,
submission attempts, inconsistent receipts and accounting mismatches fail the
run. When updating limits, review individual outcomes and explain any new miss
or higher call count. Never derive expectations from the current run.
The original six excerpts have a zero-request budget. The expanded suite
allows one simulated recovery on TenBerke and one classification on Trust
Wallet. These two cases also exercise how the report attributes gains when
local mode declines a control. Live decisions can still decline either.

## Opt-in metered run

For an intentionally paid evaluation, supply `GET_HIRED_BENCHMARK_KEY` through
the process environment and run
`node scripts/testing/smoke.ts --benchmark --live-luna` after a build.
Site pages stay offline. Only this mode forwards model requests, restricted to
20 Luna Decisions calls with redirects disabled. Public labels, simulated
control metadata and decision inputs can reach the API. No key is needed for
the default benchmark. CI never enables live calls.

`test-results/control-benchmark-live.json` compares the local and live runs.
The same usage events and pricing as **Settings → AI usage** supply estimated
USD per form, verified field and additional verified field. Tokens cover only
metered calls. Any missing price or unmetered request makes the total and
derived costs unavailable. Safety and accounting checks still apply. Live
outcomes can vary and do not update the offline baseline.

## Refreshing a capture

Use a public, unauthenticated page with no application-creation side effect.
Review and update the manifest first. With Playwright Chromium installed,
`node scripts/testing/benchmark/capture.ts mthree headlands` prints one JSON
object per selected ID in manifest order. This separate, networked command
does not type, click, log in or submit. It permits the read-only Ashby
posting query and restricts other requests to GET on listed hosts.

Review the reduced markup, required flags, option labels and identifier
relationships before replacing the corresponding entries in `snapshots.json`.
Keep the previous snapshot if a listing expires or a selector changes until
a replacement has been reviewed. Keep only structural attributes and the
reviewed labels. Exclude user values, live identifiers, cookies, scripts,
job descriptions and unreviewed text. Run the offline suite after updating
the snapshots and inspect both modes.
