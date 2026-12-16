/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Index
 */

import { configureBrowserEnvironment } from "@get-hired/browser-environment";
import { configureBrowserPermissions } from "@get-hired/browser-permissions";
import { getBrowserSession } from "@get-hired/browser-session";
import { app } from "electron";
import { createDesktopWindow } from "./window.ts";

app.setName("Get Hired");
app.enableSandbox();
app.on("window-all-closed", () => app.quit());

app.whenReady().then(() => {
    configureBrowserEnvironment(app);
    const profile = getBrowserSession();
    configureBrowserPermissions(profile);
    createDesktopWindow(profile);
});
