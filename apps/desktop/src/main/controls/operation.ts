/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Operation
 */

import type { HistoryKind } from "@get-hired/career-application";
export type Operation =
    | { action: "focusMenu"; id: string }
    | { action: "upload"; id: string; pdf: string; letter?: true }
    | { action: "reveal"; id: string }
    | { action: "next"; id: string }
    | { action: "scan"; learn?: boolean }
    | { action: "observe"; force: boolean }
    | { action: "job" | "detect" | "entry" }
    | { action: "add"; id: string; section: HistoryKind }
    | { action: "fill"; id: string; value: string; capture?: { record: string; question: string } | undefined };
