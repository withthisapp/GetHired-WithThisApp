/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Preload
 * @description Index
 */

import { contextBridge, ipcRenderer } from "electron";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, Shortcut, WorkspaceState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";

const assistant: AssistantAPI = {
    run: request => ipcRenderer.invoke("assistant:run", request),
    cancel: () => ipcRenderer.send("assistant:cancel"),
};
contextBridge.exposeInMainWorld("assistant", assistant);

const aiSettings: SettingsAPI = {
    usage: since => ipcRenderer.invoke("ai:usage", since),
    read: () => ipcRenderer.invoke("ai:settings", { action: "read" }),
    save: input => ipcRenderer.invoke("ai:settings", { action: "save", input }),
    remove: () => ipcRenderer.invoke("ai:settings", { action: "remove" }),
};
contextBridge.exposeInMainWorld("aiSettings", aiSettings);

const career: CareerAPI = {
    checkProfile: input => ipcRenderer.invoke("career:check-profile", input),
    cancelProfileCheck: () => { void ipcRenderer.invoke("career:cancel-check"); },
    pendingImport: () => ipcRenderer.invoke("resume:pending"),
    importResume: (input, mode) => ipcRenderer.invoke("resume:import", input, mode),
    reviewedDocuments: hashes => ipcRenderer.invoke("resume:reviewed", hashes),
    exploreFolder: (input, mode) => ipcRenderer.invoke("resume:folder", input, mode),
    cancelImport: () => { void ipcRenderer.invoke("resume:cancel"); },
    discardImport: id => ipcRenderer.invoke("resume:discard", id),
    confirmImport: decision => ipcRenderer.invoke("resume:confirm", decision),
    readDetails: legacy => ipcRenderer.invoke("career:read-details", legacy),
    saveDetails: details => ipcRenderer.invoke("career:save-details", details),
    read: () => ipcRenderer.invoke("career:read"),
    update: request => ipcRenderer.invoke("career:update", request),
};
contextBridge.exposeInMainWorld("career", career);

const browser: BrowserAPI = {
    modifier: process.platform === "darwin" ? "⌘" : "Ctrl+",
    setViewport: (left, top, width) => ipcRenderer.send("viewport", left, top, width),
    onShortcut(listener) {
        const receive = (_: unknown, action: Shortcut) => listener(action);
        ipcRenderer.on("shortcut", receive);
        return () => { ipcRenderer.off("shortcut", receive); };
    },
    show: screen => ipcRenderer.send("workspace:show", screen),
    toggleSidebar: () => ipcRenderer.send("workspace:toggle-sidebar"),
    readShortcuts: () => ipcRenderer.invoke("workspace:read-shortcuts"),
    saveShortcuts: sites => ipcRenderer.invoke("workspace:save-shortcuts", sites),
    tab: action => ipcRenderer.send("tab", action),
    navigate: url => ipcRenderer.send("navigate", url),
    command: action => ipcRenderer.send("command", action),
    subscribe(listener) {
        const receive = (_: unknown, state: WorkspaceState) => listener(state);
        ipcRenderer.on("state", receive);
        ipcRenderer.send("workspace:subscribe");
        return () => { ipcRenderer.off("state", receive); };
    },
};
contextBridge.exposeInMainWorld("browser", browser);
