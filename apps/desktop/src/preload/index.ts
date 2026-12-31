/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Preload
 * @description Index
 */

import type { ApplicationAction, ApplicationIndicator } from "@get-hired/browser-core";
import { contextBridge, ipcRenderer } from "electron";
import { snapshots, type Commands, type DesktopBridge, type Events, type Requests } from "../shared/ipc.ts";

function invoke<K extends keyof Requests>(
    channel: K,
    ...args: Parameters<Requests[K]>
): Promise<Awaited<ReturnType<Requests[K]>>> {
    return ipcRenderer.invoke(channel, ...args);
}

function send<K extends keyof Commands>(channel: K, ...args: Parameters<Commands[K]>) {
    ipcRenderer.send(channel, ...args);
}

const initial: Partial<Record<keyof Events, string>> = snapshots;
function subscribe<K extends keyof Events>(channel: K) {
    return (listener: (...args: Parameters<Events[K]>) => void) => {
        const receive = (_event: unknown, ...args: Parameters<Events[K]>) => void listener(...args);
        ipcRenderer.on(channel, receive);
        const snapshot = initial[channel];
        if (snapshot) {
            ipcRenderer.send(snapshot);
        }
        return () => {
            ipcRenderer.off(channel, receive);
        };
    };
}

const bridge: DesktopBridge = {
    assistant: {
        track: (command) => ipcRenderer.invoke("assistant:track", command),
        run: (request, automaticJob) => invoke("assistant:run", request, automaticJob),
        cancel: () => void send("assistant:cancel"),
    },
    aiSettings: {
        usage: (since) => invoke("ai:usage", since),
        read: () => invoke("ai:settings", { action: "read" }),
        retry: () => invoke("ai:settings", { action: "retry" }),
        useForSession: (input) => invoke("ai:settings", { action: "session", input }),
        endSession: () => invoke("ai:settings", { action: "endSession" }),
        save: (input) => invoke("ai:settings", { action: "save", input }),
        remove: () => invoke("ai:settings", { action: "remove" }),
    },
    career: {
        preferences: () => invoke("sol:preferences"),
        savePreferences: (input) => invoke("sol:save-preferences", input),
        suggestFit: (input) => invoke("resume:fit", input),
        cancelFit: () => void send("resume:cancel-fit"),
        renderResume: (version, format) => invoke("resume:render", version, format),
        versions: () => invoke("resume:versions"),
        saveVersion: (version) => invoke("resume:save", version),
        deleteResume: (id, version) => invoke("resume:remove", id, version),
        chat: (input) => invoke("career:chat", input),
        cancelChat: () => void send("career:cancel-chat"),
        checkProfile: (input) => invoke("career:check-profile", input),
        cancelProfileCheck: () => void send("career:cancel-check"),
        pendingImport: () => invoke("resume:pending"),
        importResume: (input, mode) => invoke("resume:import", input, mode),
        reviewedDocuments: (hashes) => invoke("resume:reviewed", hashes),
        reviewLocalFolder: (input) => invoke("resume:folder", input),
        chooseFolder: () => invoke("resume:choose"),
        startDiscovery: (token, previous, consent, includeBuild) =>
            invoke("resume:discover", token, previous, consent, includeBuild),
        onDiscovery: subscribe("resume:progress"),
        answerDiscovery: (answer) => invoke("resume:answer", answer),
        cancelImport: () => void send("resume:cancel"),
        discardImport: (id) => invoke("resume:discard", id),
        confirmImport: (decision) => invoke("resume:confirm", decision),
        answers: (change) => invoke("career:answers", change),
        readDetails: () => invoke("career:read-details"),
        saveDetails: (details) => invoke("career:save-details", details),
        read: () => invoke("career:read"),
        update: (request) => invoke("career:update", request),
    },
    browser: {
        present: (pageId, view) => void send("application:present", pageId, view),
        onApplicationAction: subscribe("application:action"),
        updates: subscribe("updates:state"),
        update: (command) => void send("updates:command", command),
        observe: subscribe("browser:page"),
        context: (pageId) => invoke("browser:context", pageId),
        accounts: (command) => invoke("browser:accounts", command),
        modifier: process.platform === "darwin" ? "⌘" : "Ctrl+",
        setViewport: (left, top, width) => void send("viewport", left, top, width),
        onShortcut: subscribe("shortcut"),
        show: (screen) => void send("workspace:show", screen),
        toggleSidebar: () => void send("workspace:toggle-sidebar"),
        readShortcuts: () => invoke("workspace:read-shortcuts"),
        saveShortcuts: (sites) => invoke("workspace:save-shortcuts", sites),
        tab: (action) => void send("tab", action),
        navigate: (url) => void send("navigate", url),
        command: (action) => void send("command", action),
        task: (command) => void send("tasks:command", command),
        tasks: subscribe("tasks"),
        subscribe: subscribe("state"),
    },
};

if (process.argv.includes("--application-indicator")) {
    // This isolated local view never receives the workspace bridge.
    contextBridge.exposeInMainWorld("indicator", {
        listen(listener: (state: ApplicationIndicator | null, revision: number) => void) {
            ipcRenderer.on(
                "indicator:state",
                (_event, state: ApplicationIndicator | null, revision: number) => void listener(state, revision),
            );
            ipcRenderer.send("indicator:ready");
        },
        act: (revision: number, action: ApplicationAction) => void ipcRenderer.send("indicator:act", revision, action),
    });
} else {
    for (const [name, api] of Object.entries(bridge)) {
        contextBridge.exposeInMainWorld(name, api);
    }
}
