/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Root
 * @description Index
 */

import type { SolPermissions } from "@get-hired/career-profile";
import type { ModelCall, ModelUsage } from "@get-hired/agent-settings";
import type { RuleInput, TrackerCommand, TrackerResult } from "@get-hired/career-application";
import type {
    AddRow,
    Field,
    HistoryEntry,
    JobSummary,
    Mapping,
    MemoryJob,
    Materials,
    Posting,
    Remember,
    Report,
    Source,
} from "@get-hired/career-application";

export type FlowAction =
    | "open_application"
    | "continue_as_guest"
    | "fill_fields"
    | "next_step"
    | "wait_for_login"
    | "wait_for_user"
    | "ready_to_submit";
export type ApplicationTool = Extract<Request, { action: "plan" }>["tools"][number];
export type FlowPlan = {
    tool?: ApplicationTool | undefined;
    kind: "plan";
    action: FlowAction;
    prepare: boolean;
    answer: boolean;
    attach: boolean;
    local?: boolean;
    decision?: "local" | "reused" | "initial" | "stage" | "controls" | "permissions";
};
export type MemoryOptions = {
    rule?: RuleInput | undefined;
    remember?: Remember | undefined;
    jobId?: string | undefined;
    replace?: string | undefined;
    lifetime?: import("@get-hired/career-profile/answers").Lifetime | undefined;
};
export type Request = import("./application/requests.ts").AssistantRequest;
export type FileReceipt = "selected" | "confirmed" | "review";
export type Result =
    | FlowPlan
    | {
          kind: "context";
          entry?: boolean | undefined;
          automaticJobId?: string | undefined;
          posting?: Posting | undefined;
          jobs: JobSummary[];
          revision: number;
      }
    | { kind: "expired"; posting: Posting }
    | { kind: "forgotten" }
    | {
          kind: "fields";
          token?: string;
          fields: Field[];
          add: AddRow[];
          step?: string;
          heading?: string;
          platform?: string;
          frame?: string;
          completed?: number;
          requiredComplete?: number;
          resumeRequired?: boolean;
          resumeIndex?: number;
          resumeStatus?: FileReceipt;
          letterStatus?: FileReceipt;
          final?: boolean;
          blocked?: boolean;
          resume?: string;
          next?: string;
          history?: HistoryEntry[];
          memoryJob?: MemoryJob | undefined;
          learned?: number;
          conflicts?: number;
          learnedDetails?: boolean;
          changedDetails?: boolean;
          settings?: SolPermissions;
      }
    | { kind: "exported"; saved: boolean }
    | { kind: "drafted" }
    | { kind: "identified" }
    | { kind: "rescan"; step: string }
    | {
          kind: "solved";
          reused: string[];
          verified: string[];
          attempted: string[];
          missing: string[];
          review: Record<string, string>;
          interrupted?: boolean;
      }
    | { kind: "progress"; count: number }
    | { kind: "batch"; attempted: string[]; verified: string[]; missing: string[]; untouched: string[] }
    | { kind: "document"; receipt: FileReceipt | "text"; saveFailed?: true }
    | { kind: "job"; text: string }
    | {
          kind: "matches";
          missing?: string[];
          matches: Record<string, Mapping>;
          decisions?: Record<string, NonNullable<Field["decision"]>>;
      }
    | { kind: "report"; report: Report; materials?: Materials }
    | { kind: "answer"; text: string; sources: Source[] }
    | { kind: "categories"; choices: Record<string, string> }
    | { kind: "option"; value: string }
    | { kind: "revealed"; focused: boolean }
    | { kind: "choices"; options: Record<string, string[]> }
    | { kind: "filled"; saveFailed?: boolean }
    | { kind: "error"; message: string; batch?: { attempted: string[]; verified: string[] } };
export interface AssistantAPI {
    track<C extends TrackerCommand>(command: C): Promise<TrackerResult<C["action"]>>;
    run(
        request: Request,
        automaticJob?: string,
    ): Promise<Result & { requests?: number; usage?: ModelUsage; calls?: ModelCall[] }>;
    cancel(): void;
}

export const redact = (text: string) =>
    text.replace(/\S+@\S+/g, "[email]").replace(/\+?\d[\d ().-]{6,}\d/g, "[number]");
