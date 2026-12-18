# Common Skills Repository Policy

## Repository profile

Get Hired is a desktop browser for finding jobs on LinkedIn and applying on employer sites. Write artifacts
in English and follow the user's language in conversation. Consult README.md and
any applicable AGENTS.md. Run make validate from the root for standard checks.

## Documentation and terminology

README.md indexes the project and defines terminology and user workflows.
Check apps/desktop, packages-browser and packages-ui for implementation details.
Update relevant sections inline within the authorized scope. Future working/
notes are temporary and non-authoritative. Audit context and prohibited
documentation patterns are not configured.

## Decision records

Not configured. Follow the touched document for replacement links and keep
README.md current independently of historical decisions.

## Git repositories and commits

Only Get Hired at `.` is included. No nested repositories or gitlink ordering
apply. Exclude other roots, secrets and ignored paths (.gitignore) from inspection
and staging. Inspect root status, diffs and recent subjects for authorized commit
planning. Offer Compact, Balanced (default) and Detailed. Use the configured
identity and English subjects matching recent history. Stage reviewed paths
with git add -- or selected hunks only. Review the cached diff before committing.
Push, amend and rebase require separate authorization.

## Dependency maintenance

From the root run nvm use (.nvmrc) and make install (frozen install and Electron
download). See README.md, make/maintenance.mk, package.json and pnpm-workspace.yaml.
All commands below run at the root.

| Operation | Apply | Preview | Effects |
| --- | --- | --- | --- |
| Upgrade dependencies and actions | make update-all | make update-all ARGS=--dry-run | Updates stable catalog versions including majors and checks updated action pins |
| Update GitHub Actions | make update-actions | make update-actions ARGS=--dry-run | Updates actions and checks full commit pins |
| Install/update/deduplicate | make iud | make iud ARGS=--dry-run | Writable install then make ud for constrained updates and deduplication |
| Update package manager | make update-self | make update-self ARGS=--dry-run | Updates the local pnpm pin and lockfile |

Do not repeat bundled steps. Observe the one-day release age and manual
TypeScript review. Review affected manifests, strict workspace catalog and
pnpm-lock.yaml together and run make validate. No additional recovery rules.

## Version management

README.md and make/release.mk describe the private desktop version owned by
apps/desktop/version.json. Run from the full checkout root.

| Operation | Command | Effects |
| --- | --- | --- |
| Record release input | make changeset TARGET=apps/desktop | Record desktop and shared browser changes under .changeset, default patch |
| Preview versions | make version-dry-run | List pending notes and resulting version |
| Apply versions | make version-packages | Update the manifest, quarterly changelog and ledger, then consume notes |

Only an explicit CHANNEL=stable promotion from beta can advance without notes.
Rerun make version-packages to recover an interrupted apply. Review the manifest,
history and consumed notes together. Local commands do not commit, tag or publish.

## Push and CI

Discover branch and upstream during authorized push work. Branch pushes and
pull requests run Desktop CI. Advancing the desktop version and build on
main triggers validation, signing, source tagging and automatic publication.
Desktop packages can be dispatched manually for preview builds. See README.md
for release requirements and retries.

## Plan discussion and review

Consult README.md, applicable instructions and source before asking. Keep
authorized documentation updates inline. Independent plan review is disabled.

## Handoff

Use a descriptive Markdown filename in the OS temporary directory. Include
outcome, verification and remaining work. Prefer repository-relative links
and omit secrets and private local paths.
