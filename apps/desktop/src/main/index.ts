/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Index
 */

import { configureBrowserEnvironment } from "@get-hired/browser-environment";
import { configureBrowserPermissions } from "@get-hired/browser-permissions";
import { getBrowserSession } from "@get-hired/browser-session";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { app, dialog } from "electron";
import { prepareProfile } from "./backup.ts";
import { createDesktopWindow } from "./window.ts";

const devURL = process.env.GET_HIRED_DEV_URL;
app.setName(devURL ? "Get Hired Development" : "Get Hired");
if (devURL && !app.commandLine.hasSwitch("user-data-dir")) {
    const directory = join(app.getPath("appData"), app.getName());
    mkdirSync(directory, { recursive: true });
    app.setPath("userData", directory);
    app.setPath("sessionData", directory);
}
app.enableSandbox();
app.on("window-all-closed", () => void app.quit());

app.whenReady()
    .then(() => {
        if (app.isPackaged) {
            try {
                prepareProfile(app.getPath("userData"), app.getVersion());
            } catch {
                dialog.showErrorBox(
                    "Could not prepare your profile",
                    "The backup failed or the database version is unsupported. Keep your files and reopen the previous version.",
                );
                app.quit();
                return;
            }
        }
        configureBrowserEnvironment(app);
        const profile = getBrowserSession();
        configureBrowserPermissions(profile);
        createDesktopWindow(profile, devURL);
    })
    .catch(() => {
        dialog.showErrorBox("Could not start Get Hired", "Please close the app and try again.");
        app.quit();
    });
