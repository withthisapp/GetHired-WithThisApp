# Career profile UI audit - 2026-12-16

## Summary

One navigation defect was reproduced and fixed. Section lists now retain
their position when the detail panel opens a different record.

## Scope and method

Reviewed the current desktop build in an isolated Electron session on macOS.
Used the [career profile workflow](../../README.md#career-profile) to inspect
the empty page, a populated profile, a long highlight list and local questions.
Used pointer selection and keyboard activation. No remote model requests,
production data writes, screen reader checks or user research were involved.

## Findings

### AUDIT-001 - Selected record details can be entirely out of view

- **Class** `defect`
- **Severity and confidence** P3, high confidence. Scrolling back recovers the view.
- **Evidence** Before the change, both columns shared the
  [workspace scroll container](../../packages-ui/workspace/src/workspace.css#L9).
  The [selector](../../packages-ui/career/src/index.tsx#L215) updated the
  detail content while leaving the workspace at its previous offset.
- **Decision boundary** Selecting a record should reveal the selected details
  and the edit action while retaining the user's place in the list.
- **Behavior and impact** At the minimum window size, start with a long entry,
  scroll down a list taller than the viewport, then select the last certificate.
  The selected row is visible but the entire new panel sits above the viewport.
  The user has to scroll back up to find the result. No data is lost.
- **Remediation** Give the list and details separate scroll positions in
  the two-column layout. Reset details to the heading on selection. For a
  stacked layout reveal the detail heading when it is out of view.

## Verification record

Checked 1370 × 858 and 1024 × 668 CSS pixel content areas. Neither showed
horizontal overflow. In the smaller view, the scroll container began at
y = 54. After the last selection the row began at y = 538 and its detail
panel spanned y = −819 to −628. Scrolling to the top revealed the panel.
Keyboard activation was checked for an earlier row. The final-row failure
was reproduced with a pointer.

## Resolution

[Independent scroll areas](../../packages-ui/career/src/career.css#L89)
and the [selection effect](../../packages-ui/career/src/index.tsx#L63)
keep the selected row visible and reset detail scroll. Retested in both
window sizes with pointer and keyboard. After scrolling to the end of a long
list of optional highlights and selecting the last job, detail scroll was zero.
The heading and edit control were visible in both cases. The last certificate
also opened directly from its own section.

## Follow-up checklist

- [x] `AUDIT-001` Verify with pointer and keyboard at both window sizes that
  selecting the last short record after a long record reveals the correct
  heading and edit action without manual scrolling.
