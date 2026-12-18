/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Preload
 * @description Index
 */

import { contextBridge, ipcRenderer } from "electron";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import type { SettingsAPI } from "@get-hired/agent-settings";
import type { BrowserAPI, Shortcut, TaskState, WorkspaceState } from "@get-hired/browser-core";
import type { CareerAPI } from "@get-hired/career-profile";

const assistant: AssistantAPI = {
    track: (command) => ipcRenderer.invoke("assistant:track", command),
    run: (request) => ipcRenderer.invoke("assistant:run", request),
    cancel: () => void ipcRenderer.send("assistant:cancel"),
};
contextBridge.exposeInMainWorld("assistant", assistant);

const aiSettings: SettingsAPI = {
    usage: (since) => ipcRenderer.invoke("ai:usage", since),
    read: () => ipcRenderer.invoke("ai:settings", { action: "read" }),
    save: (input) => ipcRenderer.invoke("ai:settings", { action: "save", input }),
    remove: () => ipcRenderer.invoke("ai:settings", { action: "remove" }),
};
contextBridge.exposeInMainWorld("aiSettings", aiSettings);

const career: CareerAPI = {
    preferences: () => ipcRenderer.invoke("resume:preferences"),
    savePreferences: (input) => ipcRenderer.invoke("resume:save-preferences", input),
    suggestFit: (input) => ipcRenderer.invoke("resume:fit", input),
    cancelFit: () => {
        void ipcRenderer.invoke("resume:cancel-fit");
    },
    renderResume: (version, format) => ipcRenderer.invoke("resume:render", version, format),
    versions: () => ipcRenderer.invoke("resume:versions"),
    saveVersion: (version) => ipcRenderer.invoke("resume:save", version),
    removeVersion: (id, version) => ipcRenderer.invoke("resume:remove", id, version),
    chat: (input) => ipcRenderer.invoke("career:chat", input),
    cancelChat: () => {
        void ipcRenderer.invoke("career:cancel-chat");
    },
    checkProfile: (input) => ipcRenderer.invoke("career:check-profile", input),
    cancelProfileCheck: () => {
        void ipcRenderer.invoke("career:cancel-check");
    },
    pendingImport: () => ipcRenderer.invoke("resume:pending"),
    importResume: (input, mode) => ipcRenderer.invoke("resume:import", input, mode),
    reviewedDocuments: (hashes) => ipcRenderer.invoke("resume:reviewed", hashes),
    reviewLocalFolder: (input) => ipcRenderer.invoke("resume:folder", input),
    chooseFolder: () => ipcRenderer.invoke("resume:choose"),
    startDiscovery: (token, previous, consent, includeBuild) =>
        ipcRenderer.invoke("resume:discover", token, previous, consent, includeBuild),
    onDiscovery(receive) {
        const handler = (_: Electron.IpcRendererEvent, event: Parameters<typeof receive>[0]) => void receive(event);
        ipcRenderer.on("resume:progress", handler);
        return () => {
            ipcRenderer.off("resume:progress", handler);
        };
    },
    answerDiscovery: (answer) => ipcRenderer.invoke("resume:answer", answer),
    cancelImport: () => {
        void ipcRenderer.invoke("resume:cancel");
    },
    discardImport: (id) => ipcRenderer.invoke("resume:discard", id),
    confirmImport: (decision) => ipcRenderer.invoke("resume:confirm", decision),
    answers: (change) => ipcRenderer.invoke("career:answers", change),
    readDetails: (legacy) => ipcRenderer.invoke("career:read-details", legacy),
    saveDetails: (details) => ipcRenderer.invoke("career:save-details", details),
    read: () => ipcRenderer.invoke("career:read"),
    update: (request) => ipcRenderer.invoke("career:update", request),
};
contextBridge.exposeInMainWorld("career", career);

const browser: BrowserAPI = {
    updates(listener) {
        const receive = (_: unknown, state: Parameters<typeof listener>[0]) => void listener(state);
        ipcRenderer.on("updates:state", receive);
        ipcRenderer.send("updates:subscribe");
        return () => {
            ipcRenderer.off("updates:state", receive);
        };
    },
    update: (command) => void ipcRenderer.send("updates:command", command),
    observe(listener) {
        const receive = (_: unknown, id: number, url: string, page: Parameters<typeof listener>[2]) =>
            void listener(id, url, page);
        ipcRenderer.on("browser:page", receive);
        return () => {
            ipcRenderer.off("browser:page", receive);
        };
    },
    context: (pageId) => ipcRenderer.invoke("browser:context", pageId),
    accounts: (command) => ipcRenderer.invoke("browser:accounts", command),
    modifier: process.platform === "darwin" ? "⌘" : "Ctrl+",
    setViewport: (left, top, width) => void ipcRenderer.send("viewport", left, top, width),
    onShortcut(listener) {
        const receive = (_: unknown, action: Shortcut) => void listener(action);
        ipcRenderer.on("shortcut", receive);
        return () => {
            ipcRenderer.off("shortcut", receive);
        };
    },
    show: (screen) => void ipcRenderer.send("workspace:show", screen),
    toggleSidebar: () => void ipcRenderer.send("workspace:toggle-sidebar"),
    readShortcuts: () => ipcRenderer.invoke("workspace:read-shortcuts"),
    saveShortcuts: (sites) => ipcRenderer.invoke("workspace:save-shortcuts", sites),
    tab: (action) => void ipcRenderer.send("tab", action),
    navigate: (url) => void ipcRenderer.send("navigate", url),
    command: (action) => void ipcRenderer.send("command", action),
    task: (command) => void ipcRenderer.send("tasks:command", command),
    tasks(listener) {
        const receive = (_: unknown, state: TaskState) => void listener(state);
        ipcRenderer.on("tasks", receive);
        ipcRenderer.send("tasks:subscribe");
        return () => {
            ipcRenderer.off("tasks", receive);
        };
    },
    subscribe(listener) {
        const receive = (_: unknown, state: WorkspaceState) => void listener(state);
        ipcRenderer.on("state", receive);
        ipcRenderer.send("workspace:subscribe");
        return () => {
            ipcRenderer.off("state", receive);
        };
    },
};
contextBridge.exposeInMainWorld("browser", browser);
