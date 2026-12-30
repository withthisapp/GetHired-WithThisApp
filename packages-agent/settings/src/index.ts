/**
 * @author GetHired Contributors
 * @package Agent Settings
 * @namespace Root
 * @description Index
 */

export const agentModel = { model: "gpt-6.2-sol", name: "GPT-6.2 Sol", reasoning: { effort: "medium" } } as const;

export type SettingsState = { state: "empty" | "locked" | "unavailable" | "configured" | "session" };
export type SettingsResult = SettingsState | { state: "error"; reason: "invalidKey" | "storage" };

export type Feature =
    | "flow"
    | "match"
    | "option"
    | "analyze"
    | "fit"
    | "draft"
    | "import"
    | "explore"
    | "profile"
    | "chat";
// Request-scoped only. Slots and choices come from the application's offered
// codes. Live field IDs join decisions to receipts and never enter the ledger.
export interface ModelDecision {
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

export interface ModelCall {
    feature: Feature;
    outcome: UsageEvent["outcome"];
    usage: ModelUsage;
    decisions: ModelDecision[];
}

export interface UsageEvent {
    taskId: string;
    agent: "profile" | "discovery" | "resume" | "application";
    started: number;
    duration: number;
    model: string;
    endpoint: "responses";
    feature: Feature;
    outcome: "success" | "failed" | "cancelled";
    status: number | null;
    decisions?: ModelDecision[];
    tokens?: { input: number; output: number; cached: number; written: number; reasoning: number } | undefined;
}

// USD per million tokens for the configured model.
export function estimate({ model, tokens }: UsageEvent) {
    if (!tokens || tokens.input > 272000) {
        return null;
    }
    const { input, output, cached, written } = tokens;
    const ordinary = input - cached - written;
    if (model === "gpt-6.2-sol") {
        return (ordinary * 2 + cached * 0.1 + written * 2.5 + output * 10) / 1e6;
    }
    return null;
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

export type ModelUsage = Pick<UsageRow, "requests" | "measured" | "input" | "cached" | "written" | "cost">;

// Token totals cover the requests that reported usage. A total cost is only
// meaningful when every request could be priced, including failed attempts.
export function addModelUsage(previous: ModelUsage | undefined, next: ModelUsage): ModelUsage {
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
