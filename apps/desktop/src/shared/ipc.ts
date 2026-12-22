/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Shared
 * @description Ipc
 */

import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { SettingsRequest } from "@get-hired/agent-settings/store";
import type { BrowserAPI } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";

export interface DesktopBridge {
    assistant: AssistantAPI;
    aiSettings: SettingsAPI;
    career: CareerAPI;
    browser: BrowserAPI;
}

export interface Requests {
    "assistant:track": AssistantAPI["track"];
    "assistant:run": AssistantAPI["run"];
    "ai:usage": SettingsAPI["usage"];
    "ai:settings": (request: SettingsRequest) => ReturnType<SettingsAPI["read"]>;
    "browser:context": BrowserAPI["context"];
    "browser:accounts": BrowserAPI["accounts"];
    "workspace:read-shortcuts": BrowserAPI["readShortcuts"];
    "workspace:save-shortcuts": BrowserAPI["saveShortcuts"];
    "career:chat": CareerAPI["chat"];
    "career:check-profile": CareerAPI["checkProfile"];
    "career:answers": CareerAPI["answers"];
    "career:read-details": CareerAPI["readDetails"];
    "career:save-details": CareerAPI["saveDetails"];
    "career:read": CareerAPI["read"];
    "career:update": CareerAPI["update"];
    "resume:preferences": CareerAPI["preferences"];
    "resume:save-preferences": CareerAPI["savePreferences"];
    "resume:fit": CareerAPI["suggestFit"];
    "resume:render": CareerAPI["renderResume"];
    "resume:versions": CareerAPI["versions"];
    "resume:save": CareerAPI["saveVersion"];
    "resume:remove": CareerAPI["removeVersion"];
    "resume:pending": CareerAPI["pendingImport"];
    "resume:import": CareerAPI["importResume"];
    "resume:reviewed": CareerAPI["reviewedDocuments"];
    "resume:folder": CareerAPI["reviewLocalFolder"];
    "resume:choose": CareerAPI["chooseFolder"];
    "resume:discover": CareerAPI["startDiscovery"];
    "resume:answer": CareerAPI["answerDiscovery"];
    "resume:discard": CareerAPI["discardImport"];
    "resume:confirm": CareerAPI["confirmImport"];
}

export interface Commands {
    "application:present": BrowserAPI["present"];
    "assistant:cancel": AssistantAPI["cancel"];
    "career:cancel-chat": CareerAPI["cancelChat"];
    "career:cancel-check": CareerAPI["cancelProfileCheck"];
    "resume:cancel-fit": CareerAPI["cancelFit"];
    "resume:cancel": CareerAPI["cancelImport"];
    "updates:command": BrowserAPI["update"];
    "tasks:command": BrowserAPI["task"];
    "workspace:show": BrowserAPI["show"];
    "workspace:toggle-sidebar": BrowserAPI["toggleSidebar"];
    viewport: BrowserAPI["setViewport"];
    tab: BrowserAPI["tab"];
    navigate: BrowserAPI["navigate"];
    command: BrowserAPI["command"];
}

export interface Events {
    "application:action": Parameters<BrowserAPI["onApplicationAction"]>[0];
    "resume:progress": Parameters<CareerAPI["onDiscovery"]>[0];
    "browser:page": Parameters<BrowserAPI["observe"]>[0];
    shortcut: Parameters<BrowserAPI["onShortcut"]>[0];
    "updates:state": Parameters<BrowserAPI["updates"]>[0];
    tasks: Parameters<BrowserAPI["tasks"]>[0];
    state: Parameters<BrowserAPI["subscribe"]>[0];
}

// State subscriptions request a snapshot after the listener is attached.
export const snapshots = {
    "updates:state": "updates:subscribe",
    tasks: "tasks:subscribe",
    state: "workspace:subscribe",
} as const satisfies Partial<Record<keyof Events, string>>;
