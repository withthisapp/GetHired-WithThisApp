/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Renderer
 * @description Index
 */

import "@get-hired/ui-theme/styles.css";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";
import { Workspace } from "@get-hired/ui-workspace";
import { createRoot } from "react-dom/client";

declare global {
    interface Window {
        browser: BrowserAPI;
        career: CareerAPI;
        aiSettings: SettingsAPI;
        assistant: AssistantAPI;
    }
}

createRoot(document.getElementById("root")!).render(
    <Workspace
        browser={window.browser}
        career={window.career}
        settings={window.aiSettings}
        assistant={window.assistant}
    />,
);
