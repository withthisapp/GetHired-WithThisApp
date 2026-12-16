/**
 * @author GetHired Contributers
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

export interface SettingsAPI {
    read(): Promise<SettingsResult>;
    save(input: { apiKey: string }): Promise<SettingsResult>;
    remove(): Promise<SettingsResult>;
}
