/**
 * @author GetHired Contributers
 * @package Agent Assistant
 * @namespace Root
 * @description Index
 */

import type { AddRow, Field, HistoryKind, JobSummary, Mapping, Materials, Posting,
    Remember, Report, Source } from "@get-hired/career-application";

export type Request =
    | { action: "detect"; version?: number }
    | { action: "prepare" | "refresh" | "load" | "forget"; jobId: string }
    | { action: "scan" | "job" }
    | { action: "add"; id: string; section: HistoryKind; count: number; jobId: string }
    | { action: "batch"; jobId: string; values: { id: string; value: string }[] }
    | { action: "match"; ids: string[] }
    | { action: "analyze"; text: string }
    | { action: "draft" | "option"; id: string; jobId?: string }
    | { action: "fill"; id: string; value: string; confirmed?: true; remember?: Remember; jobId?: string };
export type Result =
    | { kind: "context"; posting?: Posting; jobs: JobSummary[]; automatic: boolean; revision: number }
    | { kind: "expired"; posting: Posting }
    | { kind: "forgotten" }
    | { kind: "fields"; fields: Field[]; add: AddRow[] }
    | { kind: "progress"; count: number }
    | { kind: "job"; text: string }
    | { kind: "matches"; matches: Record<string, Mapping> }
    | { kind: "report"; report: Report; materials?: Materials }
    | { kind: "answer"; text: string; sources: Source[] }
    | { kind: "option"; value: string }
    | { kind: "filled"; saveFailed?: boolean }
    | { kind: "error"; message: string };
import type { TrackerCommand, TrackerResult } from "@get-hired/career-application";
export interface AssistantAPI { track(command: TrackerCommand): Promise<TrackerResult>; run(request: Request): Promise<Result>; cancel(): void }

export const redact = (text: string) => text.replace(/\S+@\S+/g, "[email]").replace(/\+?\d[\d ().-]{6,}\d/g, "[number]");
