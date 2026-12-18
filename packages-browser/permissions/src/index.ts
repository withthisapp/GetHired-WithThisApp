/**
 * @author GetHired Contributors
 * @package Browser Permissions
 * @namespace Root
 * @description Index
 */

import type { Session } from "electron";

export const isolatedPreferences = {
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
} as const;

export function configureBrowserPermissions(profile: Session) {
    profile.setPermissionCheckHandler(() => false);
    profile.setPermissionRequestHandler((_contents, _permission, reply) => void reply(false));
    profile.on("will-download", (event) => void event.preventDefault());
}
