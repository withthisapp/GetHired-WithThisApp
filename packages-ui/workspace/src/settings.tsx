/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Settings
 */

import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, TaskState, UpdateState } from "@get-hired/browser-core";
import { SettingsPage } from "@get-hired/ui-settings";
import { Accounts } from "./accounts.tsx";
import { Updates } from "./updates.tsx";

export default function Settings({
    browser,
    settings,
    tasks,
    update,
}: {
    browser: BrowserAPI;
    settings: SettingsAPI;
    tasks: TaskState;
    update?: UpdateState | undefined;
}) {
    return (
        <SettingsPage
            settings={settings}
            limit={tasks.limit}
            changeLimit={(limit) => void browser.task({ action: "limit", limit })}
        >
            <Accounts browser={browser} />
            {update && (
                <Updates
                    key={update.target}
                    browser={browser}
                    state={update}
                    busy={tasks.items.some((t) => t.status === "queued" || t.status === "running")}
                />
            )}
        </SettingsPage>
    );
}
