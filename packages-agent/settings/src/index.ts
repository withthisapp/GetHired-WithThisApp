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

export type SettingsState = { state: "empty" | "locked" | "unavailable" | "configured" };
export type SettingsResult = SettingsState | { state: "error"; reason: "invalidKey" | "storage" };

export type Feature =
    "flow" | "match" | "option" | "analyze" | "fit" | "draft" | "import" | "explore" | "profile" | "chat";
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

export interface SettingsAPI {
    usage(since: number): Promise<UsageRow[] | null>;
    read(): Promise<SettingsResult>;
    save(input: { apiKey: string }): Promise<SettingsResult>;
    remove(): Promise<SettingsResult>;
}
