/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Root
 * @description Index
 */

import type { LunaCall, LunaUsage } from "@get-hired/agent-settings";
import type { RuleInput, TrackerCommand, TrackerResult } from "@get-hired/career-application";
import type {
    AddRow,
    Field,
    HistoryEntry,
    HistoryKind,
    JobSummary,
    Mapping,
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
export type FlowPlan = {
    kind: "plan";
    action: FlowAction;
    prepare: boolean;
    answer: boolean;
    attach: boolean;
    local?: boolean;
};
export type MemoryOptions = {
    rule?: RuleInput | undefined;
    remember?: Remember | undefined;
    jobId?: string | undefined;
    replace?: string | undefined;
    lifetime?: import("@get-hired/career-profile/answers").Lifetime | undefined;
};
export type Request =
    | { action: "plan"; documents?: boolean | undefined; token: string; job: boolean }
    | { action: "open"; jobId: string }
    | { action: "detect"; version?: number }
    | { action: "prepare" | "refresh" | "load" | "forget"; jobId: string }
    | { action: "scan" | "job" }
    | { action: "add"; id: string; section: HistoryKind; count: number; jobId?: string | undefined }
    | { action: "letter"; documents?: boolean | undefined; jobId: string; id: string; reviewed?: string | undefined }
    | {
          action: "upload";
          documents?: boolean | undefined;
          id: string;
          jobId?: string | undefined;
          profile?: true | undefined;
      }
    | { action: "reveal"; id: string }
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
    | { action: "match"; ids: string[]; jobId?: string | undefined }
    | {
          action: "analyze";
          text: string;
          source?: Pick<Posting, "host" | "title" | "employer" | "url" | "location"> | undefined;
      }
    | { action: "draft"; id: string; jobId?: string | undefined }
    | { action: "option"; id: string; preferred?: string | undefined }
    | ({ action: "fill"; id: string; value: string; confirmed?: true | undefined } & MemoryOptions);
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
          resumeAttached?: boolean;
          letterAttached?: boolean;
          final?: boolean;
          blocked?: boolean;
          resume?: string;
          next?: string;
          history?: HistoryEntry[];
          learned?: number;
          conflicts?: number;
          learnedDetails?: boolean;
          changedDetails?: boolean;
          settings?: { learn?: boolean; autoStart?: boolean; autoNext?: boolean; upload?: boolean; reuse?: boolean };
      }
    | { kind: "progress"; count: number; failed?: string | undefined }
    | { kind: "job"; text: string }
    | { kind: "matches"; matches: Record<string, Mapping>; decisions?: Record<string, NonNullable<Field["decision"]>> }
    | { kind: "report"; report: Report; materials?: Materials }
    | { kind: "answer"; text: string; sources: Source[] }
    | { kind: "categories"; choices: Record<string, string> }
    | { kind: "option"; value: string }
    | { kind: "revealed"; focused: boolean }
    | { kind: "filled"; saveFailed?: boolean }
    | { kind: "error"; message: string };
export interface AssistantAPI {
    track(command: TrackerCommand): Promise<TrackerResult>;
    run(request: Request): Promise<Result & { requests?: number; luna?: LunaUsage; calls?: LunaCall[] }>;
    cancel(): void;
}

export const redact = (text: string) =>
    text.replace(/\S+@\S+/g, "[email]").replace(/\+?\d[\d ().-]{6,}\d/g, "[number]");
