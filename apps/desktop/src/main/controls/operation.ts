/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Operation
 */

import type { HistoryKind } from "@get-hired/career-application";
import type { MenuDecision, MenuSample } from "@get-hired/agent-assistant/service";

export interface MenuInteraction {
    element: Element;
    token: string;
    step: string;
    posting: string | undefined;
    iterator: AsyncGenerator<void | MenuSample, boolean, MenuDecision | undefined>;
    timer: number;
}

export type Operation =
    | { action: "resumeMenu"; token: string; cancel?: boolean; decision?: MenuDecision | undefined }
    | { action: "focusMenu"; id: string }
    | { action: "upload"; id: string; pdf: string; letter?: true }
    | { action: "reveal"; id: string }
    | { action: "next"; id: string }
    | { action: "scan"; learn?: boolean }
    | { action: "observe"; force: boolean }
    | { action: "job" | "detect" | "entry" }
    | { action: "add"; id: string; section: HistoryKind }
    | {
          action: "fill";
          id: string;
          value: string;
          adaptive?: boolean;
          capture?: { record: string; question: string } | undefined;
      };
