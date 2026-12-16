/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Renderer
 * @description Index
 */

import "@get-hired/ui-theme/styles.css";
import type { BrowserAPI } from "@get-hired/browser-core";
import { Workspace } from "@get-hired/ui-workspace";
import { createRoot } from "react-dom/client";

declare global {
    interface Window { browser: BrowserAPI }
}

createRoot(document.getElementById("root")!).render(<Workspace browser={window.browser}/>);
