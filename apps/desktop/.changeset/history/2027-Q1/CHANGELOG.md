# Changelog

## 1.0.1

- Keep resume import fingerprints in the main process, ignore stale fit suggestions, and keep application details readable when saved answers are damaged. Skip unknown sign-in methods and reject incomplete form scans.

- Count only dispatched autofill writes, including attempts awaiting confirmation, in the application summary.

- Protect unsent answers, cover letters and application edits, recover failed reads, and preview submitted PDFs before saving. Clarify autofill controls, career review and account status. Prevent held shortcuts from repeatedly reloading a site or selecting the address.

- Speed up application date rendering and skip impossible matches when checking posting history.

- Limit progress reads to jobs in tabs and tasks, reuse normalized posting text and keep the last reminder count if a refresh fails.
