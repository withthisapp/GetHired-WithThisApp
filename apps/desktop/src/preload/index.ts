/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Preload
 * @description Index
 */

import { contextBridge, ipcRenderer } from "electron";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, PageState, Shortcut } from "@get-hired/browser-core";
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
    setBrowsing: visible => ipcRenderer.send("browsing", visible),
    tab: action => ipcRenderer.send("tab", action),
    navigate: url => ipcRenderer.send("navigate", url),
    command: action => ipcRenderer.send("command", action),
    subscribe(listener) {
        const receive = (_: unknown, state: PageState) => listener(state);
        ipcRenderer.on("state", receive);
        return () => { ipcRenderer.off("state", receive); };
    },
};
contextBridge.exposeInMainWorld("browser", browser);
