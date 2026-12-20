/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Renderer
 * @description Index
 */

import "@get-hired/ui-theme/styles.css";
import type { DesktopBridge } from "../shared/ipc.ts";
import { Workspace } from "@get-hired/ui-workspace";
import { createRoot } from "react-dom/client";

declare global {
    interface Window extends DesktopBridge {}
}

createRoot(document.getElementById("root")!).render(
    <Workspace
        browser={window.browser}
        career={window.career}
        settings={window.aiSettings}
        assistant={window.assistant}
    />,
);
