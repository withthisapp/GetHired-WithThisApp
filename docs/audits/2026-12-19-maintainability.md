# Repository Audit - 2026-12-19

## Summary

All eight defects (four P2, four P3) were addressed and verified locally. The three optional hardening opportunities remain separate. The initial findings below describe the behavior at audit time. See the [implementation checks](#implementation-checks) for the results.

## Scope and Method

Screened 329 local source, test, workflow and configuration files, including 280 parsed JS/TS files. Examined page recognition, browser navigation and restoration, the desktop bridge, background preparation, form steps, answer selection, tracker persistence, resume drafts, update admission, backup promotion, version planning and release recovery. The [README](../../README.md) defines the workflows. Compared the [previous application review](2026-12-18-application-flow.md), including its follow-up on status lag and profile reuse. This pass uses new sequences and separate failure criteria.

The worktree changed during review, including desktop IPC, the page context helper and the README. Rechecked the new routes, callers and relevant source and contract lines. No finding depends on a temporary mismatch between versions. Used synthetic pages and profiles. Did not access user records, call a model, send an application, run a packaged installer or publish.

## Initial Findings

### AUDIT-001 - Stop leaves the country preference batch running

- **Class** `defect`
- **Severity and confidence** P2, high. Subsequent fields can be written after an explicit stop.
- **Evidence** [The country card](../../packages-ui/workspace/src/application/work-authorization.tsx#L57) sets the activity flag, awaits persistence and calls the batch directly. [Stop](../../packages-ui/workspace/src/application/step-summary.tsx#L172) reports success. [Cancellation](../../packages-ui/workspace/src/application/use-autofill.ts#L52) reaches the assistant only for [a registered controller](../../packages-ui/workspace/src/application/use-autofill.ts#L76). [Clearing continuation](../../packages-ui/workspace/src/applications.ts#L182) does not cancel this request. [The writer](../../apps/desktop/src/main/application/writing.ts#L141) checks each field, including after inspection, but never receives this stop.
- **Decision boundary** [Stop prevents future writes](../../README.md#L190). The [country rule](../../README.md#L381) can still be saved locally.
- **Behavior and impact** With reuse enabled, save two eligible answers and stop while saving, or after the first write during inspection of the second. The synthetic two-field flow recorded two writes in either case and zero cancellation calls. Keeping the panel open leaves [unmount cleanup](../../packages-ui/workspace/src/application/use-assistant.ts#L80) inactive. Previous writes require manual review.
- **Remediation** Register the operation with the same cancellation owner before saving. After the await, check whether the run is current, and forward cancellation to any dispatched batch. Repeat both interruption points with [two fields](../../scripts/testing/forms.ts#L289). Expect zero or one write respectively, a retained local preference and no delayed success replacing the stop message.

### AUDIT-002 - A generic form can inherit another job's running autofill

- **Class** `defect`
- **Severity and confidence** P2, high for batch initiation. Field writes still depend on the new page's plan and live controls.
- **Evidence** [No selected posting](../../packages-ui/workspace/src/application/autofill.ts#L239) produces an empty job ID. [Loading](../../packages-ui/workspace/src/application/job-context.ts#L33) temporarily removes context. [Invalidation](../../packages-ui/workspace/src/applications.ts#L96) permits an unknown page kind and [restores the session](../../packages-ui/workspace/src/applications.ts#L167) for the same journey, origin and empty ID. [Step identity](../../apps/desktop/src/main/controls/runtime.ts#L55) includes the URL, so [the next batch](../../packages-ui/workspace/src/application/batch.ts#L62) sees new fields. [The start effect](../../packages-ui/workspace/src/application/use-autofill.ts#L143) requires an automatic start only in the absence of a session.
- **Decision boundary** [Generic forms need manual start](../../README.md#L572). [Continuation](../../README.md#L590) follows steps for the same job.
- **Behavior and impact** Start generic A with no job materials. Follow a same-site link directly to generic B in the same frame, changing the supported jobId query value. With the panel open, a fresh scan and no duplicate, B dispatched a one-field batch even though a fresh automatic start was unavailable. [The plan gate](../../packages-ui/workspace/src/application/run-batch.ts#L72) remains active. [Local mode](../../apps/desktop/src/main/application/navigation.ts#L65) can return the requested fill action after checking the new page. The probe stopped at batch entry.
- **Remediation** Retain the last known external job identifier with continuation state and expire the session on a definite mismatch before scheduling. Reuse [the existing identifier rules](../../packages-career/storage/src/tracker/postings.ts#L13) at a shared boundary. Check A to B, equivalent links for A, A's steps with no new identifier and a frame change. B must require a new start.

### AUDIT-003 - A different saved job can be recorded against the first attempt

- **Class** `defect`
- **Severity and confidence** P2, high. The incorrect timeline and Applied status persist in local storage.
- **Evidence** [Address entry](../../packages-browser/navigation/src/index.ts#L201) creates a new journey, while [same-tab page state](../../packages-browser/navigation/src/contents.ts#L29) retains the tab's journey across in-site links. [The pending attempt](../../packages-ui/workspace/src/tracking.ts#L74) survives equal missing material IDs. [Begin](../../packages-ui/workspace/src/tracking.ts#L94) prefers it over the exact Saved match. [Storage](../../packages-career/storage/src/tracker.ts#L20) prefers that continuation over external identity lookup. [Confirmation](../../apps/desktop/src/main/tracker.ts#L78) checks the binding, origin and frame after [rebinding the returned attempt](../../apps/desktop/src/main/tracker.ts#L95).
- **Decision boundary** [The tracker](../../README.md#L269) records recognized steps and success for the relevant attempt. This path has two distinct known external identifiers.
- **Behavior and impact** Save B, start A, return through the site's list, then manually start B in the same tab without selected materials. Check correctly finds B. Begin instead appends to A, and B's recognized receipt leaves A Applied and B Saved. This reproduces even with a separate manual start. A subsequent read returns the same incorrect records.
- **Remediation** Discard conflicting pending identity on a definite external mismatch or a different exact match. Reject a conflicting continuation at storage as well. Reuse the identity comparison from AUDIT-002. Verify two distinct timelines and B Applied with A unchanged, plus ordinary multi-step continuation and Apply again.

### AUDIT-004 - Interrupted backup copies survive successful rotation

- **Class** `defect`
- **Severity and confidence** P2, high for retention. Requires process interruption after a copy is created and before promotion.
- **Evidence** [Packaged startup](../../apps/desktop/src/main/index.ts#L30) and [installation](../../apps/desktop/src/main/updates.ts#L144) enter [the staging directory flow](../../apps/desktop/src/main/backup.ts#L30). [Database copies](../../apps/desktop/src/main/backup.ts#L44) and trial files precede [promotion](../../apps/desktop/src/main/backup.ts#L56). Cleanup in finally covers ordinary exceptions. [Subsequent rotation](../../apps/desktop/src/main/backup.ts#L60) considers completed snapshot names only.
- **Decision boundary** [Backup retention](../../README.md#L49) permits deleted records in the previous backup until the next successful one.
- **Behavior and impact** A forced exit can leave a populated pending directory. A synthetic SQLite fixture placed one row in that state and deleted it from the original. Two successful backups later the latest snapshot had zero rows and the abandoned file still had one. Normal upgrade retries do not remove it.
- **Remediation** Serialize backup ownership and reclaim abandoned staging directories under that ownership during successful rotation. Protect a live writer and the last good snapshot if preparation fails. Extend [the backup test](../../apps/desktop/test/backup.test.ts#L17) with an interrupted pending copy, a failed trial and successful retry. Ensure only the latest complete backup remains.

### AUDIT-005 - New work can start while a confirmed update waits to quit

- **Class** `defect`
- **Severity and confidence** P3, medium. Reproduced a delayed exit with a local updater double. Desktop timing remains unmeasured.
- **Evidence** [The busy predicate](../../apps/desktop/src/main/ipc/updates.ts#L26) samples the pool. [Install](../../apps/desktop/src/main/updates.ts#L139) checks once, creates a backup and requests exit. The locally installed Mac implementation of [electron-updater 6.8.11](../../pnpm-workspace.yaml#L30) can wait for the native update-downloaded event when [install on quit is off](../../apps/desktop/src/main/updates.ts#L58). [Periodic observation](../../apps/desktop/src/main/observer.ts#L160) and [preparation](../../apps/desktop/src/main/preparation.ts#L57) continue. [Task admission](../../apps/desktop/src/main/pool.ts#L83) stays open until [window cleanup](../../apps/desktop/src/main/window.ts#L173) closes [the pool](../../apps/desktop/src/main/task-history.ts#L60).
- **Decision boundary** [Restart requires finished or cancelled work](../../README.md#L42). [The idle-queue test](../../apps/desktop/test/updates.test.ts#L16) covers the initial gate.
- **Behavior and impact** Confirm installation with an empty queue. During a delayed native handoff an eligible background posting can start preparation. The fixture observed installing, a running task and then cancellation on close. Started work can be interrupted. [History](../../README.md#L339) offers manual recovery for job tasks.
- **Remediation** Stop admitting new work when installation takes ownership of the idle queue. Suspend automatic sampling and restore admission on backup or updater failure. A pause alone can still accept queued tasks. Test an intervening sample, a manual request, both failure paths and preservation of the user's pause preference.

### AUDIT-006 - A save response can silently undo preview edits

- **Class** `defect`
- **Severity and confidence** P3, high for a delayed save. The persisted snapshot is correct for the initial click.
- **Evidence** [The busy fieldset](../../packages-ui/career/src/resumes.tsx#L45) ends before [Preview](../../packages-ui/career/src/resumes.tsx#L80). [Use two pages](../../packages-ui/career/src/preview.tsx#L224) still calls [change](../../packages-ui/career/src/resume/use-versions.ts#L45). After [asynchronous save](../../apps/desktop/src/preload/index.ts#L56), [the completion handler](../../packages-ui/career/src/resume/use-versions.ts#L90) loads the previous snapshot and clears dirty state.
- **Decision boundary** [The editor](../../README.md#L911) keeps a draft distinct from the saved selection and allows page-limit changes.
- **Behavior and impact** Start saving an overflowing one-page draft. During a slow save choose Use two pages. The rendered selector changes to two, then back to one when the reply arrives. The success path erases the accepted edit without warning. Repeating the edit is the only recovery.
- **Remediation** Disable draft-mutating preview actions, including applying suggestions, under the same editor lock. Keep zoom available. With a deferred save, check that no page or design edit is accepted until settlement, on both success and failure.

### AUDIT-007 - Cover letter review can display a different cached answer

- **Class** `defect`
- **Severity and confidence** P3, high. The final equality guard prevents a mismatched attachment.
- **Evidence** [Answer lookup](../../apps/desktop/src/main/application/work.ts#L122) includes context and length. [Only newly generated drafts](../../apps/desktop/src/main/application/work.ts#L152) append to history. [Preferences](../../packages-career/storage/src/resumes.ts#L19) can change without a profile revision. [Autofill](../../packages-ui/workspace/src/application/autofill.ts#L219) reloads the job, then [the panel](../../packages-ui/workspace/src/application/form.tsx#L49) chooses the last matching question by name. [Reviewed text](../../packages-ui/workspace/src/application/form.tsx#L247) must pass [the current draft check](../../apps/desktop/src/main/application/attachments.ts#L61).
- **Decision boundary** [The reviewed PDF](../../README.md#L407) should use the draft for [the active writing context](../../README.md#L586).
- **Behavior and impact** Request three reviews for the same prepared job with tone A, B, then A. The third request reuses A. The preview still shows B and attachment is rejected as stale before rendering. Reloading the same history selects B again.
- **Remediation** Bind the preview to the exact draft returned for the current job and context. Invalidate it on context changes. Verify the A/B/A sequence, unchanged-context reuse and rejection of genuinely stale reviewed text. Keep the final equality check.

### AUDIT-008 - Release planning can concatenate two YAML records

- **Class** `defect`
- **Severity and confidence** P3, high. Requires an otherwise valid quarterly ledger without a terminal line break. Normally generated files include one.
- **Evidence** [History parsing](../../packages-tools/release/src/changesets.ts#L35) accepts that input. [Planning](../../packages-tools/release/src/changesets.ts#L82) checks the current chain, then [appends serialized YAML](../../packages-tools/release/src/changesets.ts#L141) directly. [Application](../../packages-tools/release/src/transaction.ts#L105) compares bytes, writes the plan, consumes notes and clears recovery state.
- **Decision boundary** [Quarterly history](../../README.md#L1320) must retain the version and build chain. [Recovery](../../README.md#L1332) resumes incomplete writes.
- **Behavior and impact** In memory, removing only the final newline from the current quarter left one accepted history entry. The plan included eight note removals but its proposed ledger failed YAML parsing. A completed byte-level transaction would leave later planning unable to load the chain. No repository release was applied.
- **Remediation** Insert a record separator when the existing nonempty ledger lacks one. Reparse the proposed ledger before writing. Exercise empty, LF, CRLF and unterminated histories and verify the next planning pass reads both entries.

## Hardening Opportunities

### HARDENING-001 - Share the set of restorable screens

[The type](../../packages-browser/core/src/index.ts#L8), [show](../../packages-browser/navigation/src/index.ts#L134), [restore validation](../../packages-browser/navigation/src/preferences.ts#L45) and [workspace rendering](../../packages-ui/workspace/src/index.tsx#L152) enumerate the local destinations independently. Missing one runtime entry can discard an otherwise valid [session](../../README.md#L1044). On the next screen addition derive the type and both membership checks from one list in browser core. Keep Browser's active-tab check separate. Round-trip every destination and reject an unknown one.

### HARDENING-002 - Separate step observations from interaction and status priority

[inspectStep](../../apps/desktop/src/main/controls/step.ts#L15) combines upload state, add-row discovery, numbered progress, candidate rejection, [submit prevention](../../apps/desktop/src/main/controls/step.ts#L202) and [token ingredients](../../apps/desktop/src/main/controls/step.ts#L266). [StepSummary](../../packages-ui/workspace/src/application/step-summary.tsx#L87) independently computes readiness and orders feedback, including pending profile and tracker state. When changing a step rule, extract only the pure eligibility and message-priority decisions. Keep live DOM checks adjacent to the action. Replay a blocked final step, pending upload, stale scan and two eligible next buttons. Assert both the action and displayed reason.

### HARDENING-003 - Keep field meaning separate from value formatting

[historyValue](../../packages-career/application/src/suggestions.ts#L16) accepts a column decision or infers from labels, then handles section-specific values, bounded descriptions, date parts and localized month options. [Decision generation](../../packages-agent/assistant/src/application/decisions.ts#L10) already consumes column vocabulary. Adding a synonym can otherwise change how values are rendered. On the next mapping change test inferred and declared columns against the same small set of field examples before separating date and text formatting. Preserve manual-only fields, present roles and character limits.

## Initial Verification Record

Root `nvm use` and `pnpm test` passed 89 cases. Additional local checks used in-memory SQLite for tracker, draft and country flows, simulated component scheduling, page and assistant boundaries, and a synthetic field writer. The generic job transition probe recorded dispatch at batch entry. React DOM with jsdom exercised the real resume editor and preview against a synthetic overflow plan and deferred storage response. A disposable SQLite directory preserved an interrupted copy across two rotations. The update test used a delayed quit double with the actual pool and controller. The ledger check proposed changes only in memory. Reviewed the installed Mac updater branch statically. No live rendering, native update timing, model quality, packaging or full build claims.

## Original Remediation Order

1. `AUDIT-001` - Restore the immediate stop guarantee.
2. `AUDIT-002` - Halt continuation on a different job.
3. `AUDIT-003` - Apply the same identity boundary to persistent attempts.
4. `AUDIT-004` - Bound interrupted backup retention.
5. `AUDIT-005` - Close the restart admission window.
6. `AUDIT-006` - Keep the editor lock consistent.
7. `AUDIT-007` - Select the draft actually returned.
8. `AUDIT-008` - Validate the combined release ledger before consumption.

## Implementation Checks

The [application session](../../packages-ui/workspace/src/application/session.ts) owns the active operation, step progress and pending attempts. The renderer, desktop tracker and SQLite store share [posting identity rules](../../packages-career/application/src/route.ts). A step can omit a known identifier. A conflicting identifier ends continuation. Stopping a run preserves its history so the applicant can finish on the site.

`make validate` passed, including 95 tests, release preview and the desktop build. The [Electron smoke suite](../../scripts/testing/smoke.ts) passed with a temporary profile, intercepted sites and local model responses. Additional component checks used deferred replies and synthetic profiles. No live application, provider call, native installation or release was performed.

## Follow-up Checklist

- [x] `AUDIT-001` - Stopping during a preference save retained the local rule and wrote zero fields. Stopping during the second inspection left one write. Delayed results could not override the stop message or [release a newer run](../../packages-ui/workspace/test/batch.test.ts).
- [x] `AUDIT-002` - The [same-tab Electron scenario](../../scripts/testing/forms.ts) kept B empty until a new start. Equivalent links and steps without an identifier retained A. Changing the frame halts automatic continuation.
- [x] `AUDIT-003` - The saved B attempt received the receipt and A remained Applying. [Storage checks](../../packages-career/storage/test/tracker.test.ts) also covered conflicting continuations, exact links without platform IDs and separate attempts.
- [x] `AUDIT-004` - An [exclusive backup trial](../../apps/desktop/test/backup.test.ts) protected an active writer and the last good snapshot. Successful rotation removed abandoned copies.
- [x] `AUDIT-005` - A [delayed updater](../../apps/desktop/test/updates.test.ts) blocked new tasks and [sampling](../../apps/desktop/test/observer.test.ts). Backup and updater failures restored admission without clearing a user pause.
- [x] `AUDIT-006` - A deferred save in the [resume editor](../../packages-ui/career/src/resumes.tsx) blocked layout and suggestion edits while zoom remained available. Success and failure both released the controls.
- [x] `AUDIT-007` - The [cover letter check](../../scripts/testing/forms.ts) returned to the original text and evidence after switching preferences A/B/A. It rejected B's stale review and attached the reviewed A PDF.
- [x] `AUDIT-008` - [Release tests](../../packages-tools/release/test/changesets.test.ts) read back the combined quarterly ledger with LF, CRLF and missing final newlines. An invalid combined document failed before any notes were consumed.
