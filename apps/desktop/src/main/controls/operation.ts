/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Operation
 */

import type { HistoryKind } from "@get-hired/career-application";
import type { MenuDecision, MenuSample } from "@get-hired/agent-assistant/service";

export interface ControlInteraction {
    element: Element;
    token: string;
    step: string;
    posting: string | undefined;
    iterator: AsyncGenerator<void | MenuSample | { dateKey: string }, boolean, MenuDecision | undefined>;
    timer: number;
}

export type Operation =
    | { action: "resumeInteraction"; token: string; cancel?: boolean; decision?: MenuDecision | undefined }
    | { action: "focusMenu"; id: string; preview?: true }
    | { action: "upload"; id: string; pdf: string; kind: "letter" | "resume" }
    | { action: "reveal"; id: string }
    | { action: "next"; id: string }
    | { action: "scan"; learn?: boolean }
    | { action: "observe"; force: boolean }
    | { action: "overview"; route: string; form: string }
    | { action: "job" | "detect" | "entry" }
    | { action: "add"; id: string; section: HistoryKind }
    | {
          action: "fill";
          id: string;
          value: string;
          adaptive?: boolean;
          prerequisite?: string | undefined;
          capture?: { record: string; question: string } | undefined;
      };
