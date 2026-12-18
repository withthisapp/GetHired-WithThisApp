/**
 * @author GetHired Contributors
 * @package Browser Environment
 * @namespace Root
 * @description Index
 */

import type { App } from "electron";

export function configureBrowserEnvironment(app: App) {
    const platform = app.userAgentFallback.split(" AppleWebKit/")[0];
    const major = process.versions.chrome.split(".")[0];
    app.userAgentFallback =
        platform + " AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Safari/537.36";
}
