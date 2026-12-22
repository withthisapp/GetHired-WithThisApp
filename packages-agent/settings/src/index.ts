/**
 * @author GetHired Contributors
 * @package Agent Settings
 * @namespace Root
 * @description Index
 */

export const resumeModel = {
    model: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    reasoning: { effort: "medium" },
} as const;

export type SettingsState = { state: "empty" | "locked" | "unavailable" | "configured" | "session" };
export type SettingsResult = SettingsState | { state: "error"; reason: "invalidKey" | "storage" };

export type Feature =
    "flow" | "match" | "option" | "analyze" | "fit" | "draft" | "import" | "explore" | "profile" | "chat";
// Request-scoped only. Slots and choices come from the application's offered
// codes. Live field IDs join decisions to receipts and never enter the ledger.
export interface LunaDecision {
    slot: string;
    fieldIds?: string[];
    choice?: string;
    confidence?: number;
    reason:
        | "accepted"
        | "missing"
        | "duplicate"
        | "refused"
        | "invalid"
        | "not_offered"
        | "low_confidence"
        | "manual"
        | "needs_review"
        | "source_rejected"
        | "source_mismatch"
        | "dependent"
        | "ambiguous"
        | "stage_rejected"
        | "intent_rejected"
        | "different"
        | "reuse_declined";
}

export interface LunaCall {
    feature: Feature;
    outcome: UsageEvent["outcome"];
    usage: LunaUsage;
    decisions: LunaDecision[];
}

export interface UsageEvent {
    taskId: string;
    agent: "profile" | "discovery" | "resume" | "application";
    started: number;
    duration: number;
    model: string;
    endpoint: "decisions" | "responses";
    feature: Feature;
    outcome: "success" | "failed" | "cancelled";
    status: number | null;
    decisions?: LunaDecision[];
    tokens?: { input: number; output: number; cached: number; written: number; reasoning: number } | undefined;
}

export interface UsageRow {
    model: string;
    feature: Feature;
    requests: number;
    failed: number;
    cancelled: number;
    duration: number;
    measured: number;
    input: number | null;
    output: number | null;
    cached: number | null;
    written: number | null;
    reasoning: number | null;
    cost: number | null;
}

export type LunaUsage = Pick<UsageRow, "requests" | "measured" | "input" | "cached" | "written" | "cost">;

// Token totals cover the requests that reported usage. A total cost is only
// meaningful when every request could be priced, including failed attempts.
export function addLunaUsage(previous: LunaUsage | undefined, next: LunaUsage): LunaUsage {
    if (!previous) {
        return next;
    }
    const measured = previous.measured + next.measured;
    const sum = (key: "input" | "cached" | "written") => (measured ? (previous[key] ?? 0) + (next[key] ?? 0) : null);
    return {
        requests: previous.requests + next.requests,
        measured,
        input: sum("input"),
        cached: sum("cached"),
        written: sum("written"),
        cost: previous.cost === null || next.cost === null ? null : previous.cost + next.cost,
    };
}

export interface SettingsAPI {
    usage(since: number): Promise<UsageRow[] | null>;
    read(): Promise<SettingsResult>;
    retry(): Promise<SettingsResult>;
    useForSession(input: { apiKey: string }): Promise<SettingsResult>;
    endSession(): Promise<SettingsResult>;
    save(input: { apiKey: string }): Promise<SettingsResult>;
    remove(): Promise<SettingsResult>;
}
