# Repository Audit - 2026-12-25

## Summary

Get Hired has one confirmed P2 defect in application tracking. Two distinct
job-specific application paths can share a pending attempt. A confirmation
for the second job then marks the first one as applied.

## Scope and Method

Reviewed the current GetHired-WithThisApp worktree, focusing on generic form
recognition, same-tab navigation, autofill session identity and tracker storage.
Compared the application and autofill contracts with the renderer, desktop
tracker and SQLite tests. The prior application flow, maintainability and
document audits did not cover this identity mismatch. Used synthetic URLs,
page observations and in-memory stores. No browser session, employer site,
model call or real application was involved.

## Findings

### AUDIT-001 - Distinct job paths can share an application and its receipt

- **Class** `defect`
- **Severity and confidence** P2, high. Reproduced the incorrect durable
  status and timeline through the desktop tracker and SQLite store.
- **Evidence** [Attempt matching](../../README.md#L334-L349) and
  [session boundaries](../../README.md#L703-L708) require different known jobs
  to break continuation. [applicationRoute](../../packages-career/application/src/route.ts#L29-L33)
  recognizes the job-specific path before `/apply`. For an ordinary host,
  [externalJob](../../packages-career/application/src/route.ts#L75-L97) only
  checks query identifiers. [The session](../../packages-ui/workspace/src/application/session.ts#L77-L89)
  compares those empty IDs as compatible. [Exact lookup](../../packages-career/storage/src/tracker/postings.ts#L29-L53)
  also excludes every link ending in `/apply` from stable URL matching.
- **Decision boundary** Unidentified steps may continue a pending application.
  These two paths identify different jobs even without saved materials.
  [Overview recovery](../../apps/desktop/src/main/application/inspection.ts#L104-L133)
  can return no posting. The [tracker source](../../packages-ui/workspace/src/tracking.ts#L27-L42)
  then uses the form URL. [Manual starts](../../README.md#L680-L682)
  allow this case on generic forms.
- **Behavior and impact** On the same origin, in one tab journey and top-level
  frame, start filling `/jobs/123/apply`. Follow an in-page link to
  `/jobs/456/apply` and begin the second form. Neither form has a detected
  posting or selected materials. With no exact match,
  [the session](../../packages-ui/workspace/src/application/session.ts#L258-L270)
  passes the previous ID through [begin](../../packages-ui/workspace/src/tracking.ts#L89-L110).
  [Storage](../../packages-career/storage/src/tracker.ts#L20-L58) reuses that ID
  and [appends the second step](../../packages-career/storage/src/tracker.ts#L83-L98)
  to the first job. On a recognized same-origin completion page,
  [the desktop guard](../../apps/desktop/src/main/tracker.ts#L89-L123)
  accepts the binding. The only record is now job 123, marked Applied with
  both steps. Reloading preserves the mixed timeline. In a fresh journey,
  the same path can also miss its prior submission and start a duplicate
  without **Apply again**. This changes local tracking only.
- **Remediation** When no stronger platform or query identifier exists,
  use the canonical job-specific path already recognized by the shared
  route parser for both session identity and tracker matching. Keep
  generic steps like `/profile` unidentified. Compare stored links using
  the same rule when their identifier is empty. Extend the
  [session](../../packages-ui/workspace/test/batch.test.ts#L25-L36) and
  [storage](../../packages-career/storage/test/tracker.test.ts#L65-L97)
  cases to require two attempts, confirmation only on the second and an
  exact match after reopening the same job. Preserve the unidentified-step
  and explicit-query controls.

## Verification Record

Ran Node 24.17.0 with the real route parser, session comparison, desktop
tracker, command schema and in-memory career store. Stubbed Electron's unused
file dialog and supplied a synthetic active page and observations. The two
canonical routes differed, both external IDs were empty and `continues`
returned true. A confirmation on `/thanks` produced one Applied row for 123.
Repeating with `/apply?jobId=123` and `/apply?jobId=456` produced two rows,
123 Applying and 456 Applied. A separate store check found no exact match
on reopening the submitted path and accepted a new attempt with `again: false`.
Actual page detection and React rendering were outside this check.

## Suggested Remediation Order

1. `AUDIT-001` - Align identity checks before recording more steps and receipts.

## Follow-up Checklist

- [ ] `AUDIT-001` - Separate different job paths and recover the same attempt for the same job.
