# Repository Audit - 2026-12-19

## Summary

Two optional hardening opportunities remain. The [application flow review](2026-12-18-application-flow.md)
tracks the separate authenticated Workday check.

## Scope and Method

Reviewed local screen restoration, form inspection, status and answer selection
against the [desktop workflows](../../README.md) using synthetic pages and profiles.

## Hardening Opportunities

### HARDENING-002 - Separate step observations from interaction and status priority

[inspectStep](../../apps/desktop/src/main/controls/step.ts#L15) combines upload state, add-row discovery, numbered progress, candidate rejection, [submit prevention](../../apps/desktop/src/main/controls/step.ts#L202) and [token ingredients](../../apps/desktop/src/main/controls/step.ts#L266). [StepSummary](../../packages-ui/workspace/src/application/step-summary.tsx#L87) independently computes readiness and orders feedback, including pending profile and tracker state. When changing a step rule, extract only the pure eligibility and message-priority decisions. Keep live DOM checks adjacent to the action. Replay a blocked final step, pending upload, stale scan and two eligible next buttons. Assert both the action and displayed reason.

### HARDENING-003 - Keep field meaning separate from value formatting

[historyValue](../../packages-career/application/src/suggestions.ts#L16) accepts a column decision or infers from labels, then handles section-specific values, bounded descriptions, date parts and localized month options. [Decision generation](../../packages-agent/assistant/src/application/decisions.ts#L10) already consumes column vocabulary. Adding a synonym can otherwise change how values are rendered. On the next mapping change test inferred and declared columns against the same small set of field examples before separating date and text formatting. Preserve manual-only fields, present roles and character limits.
