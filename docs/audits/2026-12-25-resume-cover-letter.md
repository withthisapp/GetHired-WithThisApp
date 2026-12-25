# Repository Audit - 2026-12-25

## Remediation verification

The findings and source line references below describe the original review. The follow-up used the document editor, revision store and career schema v15. The checklist records the observed cases only.

- **Routing and delivery (001, 007, 008).** Sol classified the negated writing sample and transcript as manual, the three localized resumes as resumes and the letter as a letter. Replaying those decisions against isolated Electron file inputs produced no resume writes to the three incompatible fields, even with a misleading input name. A reduced profile selection required an explicit action. Default selections with 3, 301 and 501 confirmed project highlights all contained two. A fresh unique matching field on the same job accepted a reviewed letter as text or PDF without key access. Duplicate fields, a changed limit or format, another job and an obsolete approval failed the reuse check.
- **History, coverage and quantities (002–004).** A rename retained the approved draft. A manual letter saved with learning disabled survived target adaptation, restart and a subsequent resume edit. Removing PostgreSQL left the profile evidence available and made coverage unknown. A simulated two-source assessment needed both sources in the final claims. The shared validator rejected changed counts, scale and units. A job-only greeting for Team 42 passed. Classic, Modern and Compact each produced a one-page PDF with a Spanish section heading.
- **Execution and memory (005, 006).** Simulated responses created a draft and requested review in two writer turns. A single review HTTP 401 ended the task with the key-access error. An editorial issue allowed a corrected version through review. Rechecking the same candidate reused the verdict. A changed draft could not inherit approval. Concurrent edits on another job did not interrupt the writer. Revoking an inspected preference or disabling reuse did. The writer and reviewer received eligible style instructions without raw edits from other jobs.
- **Rain acceptance.** On the public Software Engineer - Wallets application, an isolated fictional profile filled nine verified controls, seven required. A single selected resume matched the generated one-page PDF byte for byte. Site writes and upload requests were blocked, so the site receipt remained unconfirmed. No submission was attempted. The form had no letter slot. A separate replay of the captured posting and a simulated user edit produced a 481-character letter within a 1,000-character target and retained the prior text. The new draft respected the learned preference for a concise close.

## Original summary

Get Hired has eight findings in resume and cover letter preparation and delivery. The highest risk is that a label asking for a different document can reach resume dispatch. No production code was changed.

## Scope and Method

Reviewed the local GetHired-WithThisApp worktree at `4d903d4` including pending changes. Followed the [application workflow](../../README.md#L225), [document editor](../../README.md#L879), [storage](../../README.md#L311), [task lifecycle](../../README.md#L377) and [tool limits](../../README.md#L1458) across desktop, career, agent and UI packages. Checked both existing reports in this directory. Used synthetic controls, in-memory SQLite, a local task pool and simulated model responses. No live site, real applicant, paid model, native file delivery or submission was used. UI evidence below is from component code and its data, without a visual walkthrough.

## Findings

### AUDIT-001 - A keyword can route the resume to the wrong file input

- **Class** `defect`
- **Severity and confidence** P1, high for routing. Actual site acceptance was not exercised.
- **Evidence** [Control discovery](../../apps/desktop/src/main/controls/files.ts#L42), [file dispatch](../../apps/desktop/src/main/controls/files.ts#L189), [planner input](../../packages-agent/assistant/src/application/flow.ts#L59), [letter classification](../../packages-agent/assistant/src/documents.ts#L342), [final checks](../../apps/desktop/src/main/application/attachments.ts#L197), [workflow](../../README.md#L225).
- **Decision boundary** The applicant permits delivery of a particular document to an appropriate empty control. An unchanged control can still have the wrong purpose.
- **Behavior and impact** With a single visible PDF input labeled “Do not upload a résumé. Upload a writing sample.”, the scanner returned a resume ID. The planner saw only “Resume (empty verified PDF input)”. Choosing the offered resume tool and repeating the scan with that ID dispatched `Resume.pdf` to a test sink. “Your transcript” with the name `resume_upload` reached the same sink. Conversely, “Lebenslauf”, “履歴書” and “Curriculum vitae” with neutral attributes reached only a classifier that excludes resumes. A real site may store the file immediately.
- **Remediation** Expose safe public labels, instructions and format constraints to one document classifier. Keep eligibility, authorization and live identity checks local. Decline ambiguous or contradictory targets. Exercise these five controls plus an ordinary resume and a dedicated cover letter. Verify the selected document and zero dispatches for mismatches.

### AUDIT-002 - Saving a version name can silently delete an edited letter

- **Class** `defect`
- **Severity and confidence** P2, high
- **Evidence** [Save and invalidation](../../packages-career/storage/src/resumes.ts#L34), [editor entry points](../../packages-ui/career/src/resume/use-versions.ts#L45), [save controls](../../packages-ui/career/src/resume/toolbar.tsx#L61), [letter edits](../../packages-career/storage/src/applications.ts#L160), [existing test](../../packages-career/storage/test/profile.test.ts#L356), [contract](../../README.md#L898).
- **Decision boundary** Invalidation of delivery on version changes is intentional. The failure is losing saved user text through an ordinary save without a warning or recovery path.
- **Behavior and impact** Save a manual letter with learning off. Select the linked resume in Resumes, rename it and save. The new version has identical body text, no letter and no feedback record. The editor warning depends on the initial object and is cleared on change. The [adaptation path](../../apps/desktop/src/main/application/work.ts#L206) also replaces the sole letter before [preview returns](../../apps/desktop/src/main/application/attachments.ts#L149). A simulated target change replaced the edit even though no delivery occurred.
- **Remediation** Preserve the last user-saved text independently of delivery eligibility. Stage a changed target as a draft. Verify rename, content edit, rejected preview and reopen with learning off. Old approval must never authorize a changed document. Preserve explicit deletion and revocation rules.

### AUDIT-003 - A source ID is counted as proof of final wording

- **Class** `defect`
- **Severity and confidence** P2, high
- **Evidence** [Requirement summary](../../README.md#L884), [projection](../../packages-career/storage/src/applications.ts#L87), [coverage count](../../packages-ui/workspace/src/application/materials.tsx#L37), [detail label](../../packages-ui/workspace/src/application/materials.tsx#L212), [letter context](../../packages-agent/assistant/src/documents.ts#L175).
- **Decision boundary** The profile can support a requirement that the submitted wording omits.
- **Behavior and impact** Saved a rewrite removing PostgreSQL from the only selected fact for “Must use PostgreSQL”. Both composed and stored resume text omitted it. The UI predicate still produced 1/1 and “In resume”. It also accepts any one source of a multi-source requirement. Letter drafting receives the prior analysis alongside the edited resume.
- **Remediation** Keep profile support distinct from coverage in a particular revision. Have Sol assess the final wording against the requirements and mark affected assessments stale on content edits. Repeat the deletion and a two-source case. Neither may claim full coverage without support in the current text.

### AUDIT-004 - Number matching both admits changed metrics and rejects job names

- **Class** `defect`
- **Severity and confidence** P2, high for local validation
- **Evidence** [Grounding contract](../../README.md#L890), [numeric helper](../../packages-agent/assistant/src/evidence.ts#L98), [resume and letter checks](../../packages-agent/assistant/src/documents.ts#L103), [separate shortening check](../../packages-agent/assistant/src/resume.ts#L83), [job-only passages](../../packages-agent/assistant/src/documents.ts#L310).
- **Decision boundary** Local checks validate attributable quantities. An independent review can still reject bad wording.
- **Behavior and impact** Given “10 clients”, both builders accepted “10M clients” and rejected “11 clients”. The letter builder rejected “Dear Team 42,” without career citations even though the employer was Team 42 and the next paragraph cited a confirmed fact. This demonstrates a validation gap, with no evidence that a real reviewer would approve an inflated metric.
- **Remediation** Share quantity validation across writing and shortening. Bind magnitude and units to the cited fact and support separate references to job text for non-biographical statements. Test the two counts, a unit change, the employer greeting and an uncited personal claim.

### AUDIT-005 - Review access errors are presented as drafting errors

- **Class** `defect`
- **Severity and confidence** P2, high for error handling. Real retry frequency is unknown.
- **Evidence** [Request limits](../../README.md#L1481), [review call](../../packages-agent/assistant/src/documents.ts#L214), [credential error](../../packages-agent/runtime/src/index.ts#L124), [tool catch](../../packages-agent/runtime/src/loop.ts#L71), [outer status check](../../packages-agent/runtime/src/loop.ts#L215).
- **Decision boundary** Tool outputs must not expose raw exceptions. Authorization failure calls for operator action.
- **Behavior and impact** Simulated a successful writer and a 401 from independent review. The writer saw “Unavailable or invalid selection” and could call again. A scripted retry on every opportunity consumed 10 writer turns and 9 failed reviews before a generic “No verified letter draft” error. The existing cap held and no unreviewed draft was saved.
- **Remediation** Propagate non-revisable errors out of the tool loop through a safe typed failure. Keep editorial issues available for revision. Share the parent deadline with review. Replay a 401 and verify one writer request, one review, actionable feedback and no commit. A valid critique should still permit a revision.

### AUDIT-006 - Editing one application can interrupt another job

- **Class** `defect`
- **Severity and confidence** P2, high
- **Evidence** [Concurrent work](../../README.md#L377), [feedback read](../../packages-career/storage/src/applications.ts#L101), [context checks](../../apps/desktop/src/main/application/work.ts#L78), [writer retrieval](../../packages-agent/assistant/src/documents.ts#L288).
- **Decision boundary** A revoked source or changed writing authorization must stop reuse. An unrelated new example does not invalidate earlier evidence.
- **Behavior and impact** With learning and reuse on, saved an edit to job B while the first simulated writer request for A was in flight. A had not retrieved B. A failed after its successful response with “Job, writing preferences or profile changed”. Each check reads and compares the entire feedback list. A requires a retry.
- **Remediation** Snapshot available examples and check revocation of the specific records used plus the current task's actual dependencies. Replay the two-job case, then revoke a consulted source or disable reuse. Only the latter changes should invalidate affected work.

### AUDIT-007 - Reopening the same field loses key-free letter routing

- **Class** `defect`
- **Severity and confidence** P3, high for the session and routing path
- **Evidence** [Reuse promise](../../README.md#L232), [session reset](../../apps/desktop/src/main/application/inspection.ts#L197), [planner key access](../../apps/desktop/src/main/application/navigation.ts#L90), [classification gate](../../apps/desktop/src/main/application/navigation.ts#L251), [slot selection](../../packages-ui/workspace/src/application/batch.ts#L60), [draft reuse](../../apps/desktop/src/main/application/work.ts#L216).
- **Decision boundary** A stored draft can support a fresh decision. A prior field handle cannot authorize a write.
- **Behavior and impact** A matching saved draft returned with zero model calls. In a separate field-state probe the same textarea retained its classification on rescan but lost its slot after a document reload. The planner requests a key before classification and skips the classifier without one. The text remains available in job materials.
- **Remediation** Match a fresh, eligible, unique control against the same verified job and prior target before requesting a key. Preserve the observed native limit separately from any inferred restriction. Test reload with no key, a changed limit, two identical controls and a different job. Recheck permission and live identity before any delivery.

### AUDIT-008 - Default profile resumes can exceed their own input limits

- **Class** `defect`
- **Severity and confidence** P3, high for valid large profiles
- **Evidence** [Default selection contract](../../README.md#L1126), [profile schema](../../packages-career/profile/src/model.ts#L128), [selection limits](../../packages-career/profile/src/document.ts#L94), [defaults](../../packages-career/profile/src/document.ts#L133), [renderer limits](../../apps/desktop/src/main/tex/engine.ts#L23), [profile fallback](../../apps/desktop/src/main/application/attachments.ts#L202).
- **Decision boundary** The renderer can reject unreasonable input. The app should not create an invalid default from an accepted profile.
- **Behavior and impact** A valid project with three confirmed highlights selected all three despite the documented two. At 301 highlights the default produced 303 rows and failed before TeX. At 501 the version schema rejected the selection before layout. Manual deselection can recover. The fallback attachment also uses this default. A tailored Sol selection need not encounter this limit.
- **Remediation** Build a bounded editable starting selection, preserve all available evidence for explicit selection, and align the documented default. Check the three sizes and verify that an invalid or silently truncated fallback never goes to the site.

## Hardening Opportunities

### HARDENING-001 - Preserve role context in the independent review

The [writer](../../packages-agent/assistant/src/evidence.ts#L57) sees experience kind and role. [Resolved evidence](../../packages-agent/assistant/src/evidence.ts#L86) omits both. A captured simulated letter review for a project confirmed the missing kind. The reviewer can sometimes recover it from the resume but additional examples can be absent there. Include the cited role type and minimal owner reference in the review payload. Compare two otherwise identical project and employment facts and check the reviewer can distinguish them.

### HARDENING-002 - Share policy boundaries while keeping data scopes distinct

[Answer memory](../../packages-agent/assistant/src/application/memory.ts#L24) operates on scoped references. [Writing feedback](../../packages-agent/assistant/src/documents.ts#L288) uses literal matching and returns up to three masked before-and-after documents. Extract smaller user-approved style examples with source and revocation information. Verify that applying style never imports facts from another application. Keep raw answers out of the writing tool.

The [writer](../../packages-agent/assistant/src/documents.ts#L42), [shortening tool](../../packages-agent/assistant/src/resume.ts#L26) and [layout](../../packages-career/profile/src/document.ts#L12) duplicate section vocabulary. Use the renderer's supported section list and a localized heading policy. Test each template with a non-English document. Keep rendering limits and selected user preferences enforceable.

## Positive Observations

No runtime replacement of prototypes or third-party methods was found in the reviewed production paths. [Native input](../../apps/desktop/src/main/controls/runtime.ts#L181) calls the existing setter. [Editor remount recovery](../../apps/desktop/src/main/application/attachments.ts#L126) compares a copy under document and step guards. [Greenhouse input switching](../../apps/desktop/src/main/controls.ts#L88) and [platform receipts](../../apps/desktop/src/main/controls/upload.ts#L113) encode site mechanics. Preserve those checks while separating them from document purpose. Background job continuation after pausing site writes is [documented](../../README.md#L697).

## Verification Record

All 40 tests passed across seven files using Node's test runner. The files were `resume.test.ts` in the assistant, `profile.test.ts` in storage, `preparation.test.ts`, `tex.test.ts` and `pool.test.ts` in desktop, plus `batch.test.ts` and `review.test.ts` in workspace. The additional probes described above were temporary and offline. The review did not measure model quality, latency, browser rendering, or real provider failure rates.

## Suggested Remediation Order

1. `AUDIT-001` - Prevent unintended document disclosure.
2. `AUDIT-002` - Preserve user-authored text.
3. `AUDIT-003` and `AUDIT-004` - Make claims and coverage verifiable against the selected version.
4. `AUDIT-005` and `AUDIT-006` - Stop avoidable model work and interruptions.
5. `AUDIT-007` and `AUDIT-008` - Restore predictable reuse and defaults.

## Follow-up Checklist

- [x] `AUDIT-001` - Only the intended document reaches an eligible target.
- [x] `AUDIT-002` - Editing a version or previewing another target preserves recoverable manual text.
- [x] `AUDIT-003` - Coverage reflects the current wording.
- [x] `AUDIT-004` - Quantities and job references use the appropriate evidence.
- [x] `AUDIT-005` - A review access error stops further calls with a useful reason.
- [x] `AUDIT-006` - Unrelated edits leave active document work intact.
- [x] `AUDIT-007` - A verified unchanged target can reuse a letter after reload without a key.
- [x] `AUDIT-008` - Large profiles start with a valid selection.
