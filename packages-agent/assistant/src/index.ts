/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Root
 * @description Index
 */

import type { ModelCall, ModelUsage } from "@get-hired/agent-settings";
import type { RuleInput, TrackerCommand, TrackerResult } from "@get-hired/career-application";
import type {
    AddRow,
    Field,
    HistoryEntry,
    HistoryKind,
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
export const applicationTools = ["questions", "history", "resume", "letter"] as const;
export type ApplicationTool = (typeof applicationTools)[number];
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
export type Request =
    | { action: "plan"; tools: ApplicationTool[]; documents?: boolean | undefined; token: string; job: boolean }
    | { action: "open"; jobId: string }
    | { action: "detect"; version?: number }
    | { action: "prepare" | "refresh" | "load" | "forget"; jobId: string }
    | { action: "scan" | "job" }
    | { action: "add"; id: string; section: HistoryKind; count: number; jobId?: string | undefined }
    | { action: "forgetStyle"; jobId: string; version: string }
    | { action: "exportLetter"; jobId: string; expected: string }
    | { action: "composeLetter"; jobId: string; regenerate?: boolean | undefined }
    | { action: "editLetter"; jobId: string; expected: string; text: string }
    | {
          action: "letter";
          preview?: true | undefined;
          documents?: boolean | undefined;
          jobId: string;
          id: string;
          reviewed?: string | undefined;
      }
    | {
          action: "upload";
          documents?: boolean | undefined;
          id: string;
          jobId?: string | undefined;
          profile?: true | undefined;
          version?: string | undefined;
      }
    | { action: "reveal"; id: string }
    | { action: "choices"; ids: string[] }
    | { action: "next"; id: string }
    | {
          action: "batch";
          adaptive?: true | undefined;
          jobId?: string | undefined;
          values: {
              id: string;
              value: string;
              resolveOption?: true | undefined;
              profile?: true | undefined;
              memory?: string | undefined;
          }[];
      }
    | { action: "solve"; token: string; ids: string[]; jobId?: string | undefined }
    | { action: "match"; ids: string[]; jobId?: string | undefined }
    | {
          action: "analyze";
          text: string;
          source?: Pick<Posting, "host" | "title" | "employer" | "url" | "location"> | undefined;
      }
    | { action: "draft"; id: string; jobId?: string | undefined }
    | { action: "option"; id: string; preferred?: string | undefined }
    | ({ action: "fill"; id: string; value: string; confirmed?: true | undefined } & MemoryOptions);
export type FileReceipt = "selected" | "confirmed" | "review";
export type Result =
    | FlowPlan
    | {
          kind: "context";
          entry?: boolean | undefined;
          automaticJobId?: string | undefined;
          posting?: Posting | undefined;
          jobs: JobSummary[];
          automatic: boolean;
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
          settings?: {
              learn?: boolean;
              applyOnOpen?: boolean;
              autoStart?: boolean;
              autoNext?: boolean;
              upload?: boolean;
              reuse?: boolean;
          };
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
    | { kind: "progress"; count: number; verified?: string[]; missing?: string[]; untouched?: string[] }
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
    | { kind: "error"; message: string };
export interface AssistantAPI {
    track(command: TrackerCommand): Promise<TrackerResult>;
    run(request: Request): Promise<Result & { requests?: number; usage?: ModelUsage; calls?: ModelCall[] }>;
    cancel(): void;
}

export const redact = (text: string) =>
    text.replace(/\S+@\S+/g, "[email]").replace(/\+?\d[\d ().-]{6,}\d/g, "[number]");
