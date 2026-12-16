/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Preload
 * @description Index
 */

import { contextBridge, ipcRenderer } from "electron";
import type { BrowserAPI, PageState, Shortcut } from "@get-hired/browser-core";

const browser: BrowserAPI = {
    modifier: process.platform === "darwin" ? "⌘" : "Ctrl+",
    setViewport: (left, top) => ipcRenderer.send("viewport", left, top),
    onShortcut(listener) {
        const receive = (_: unknown, action: Shortcut) => listener(action);
        ipcRenderer.on("shortcut", receive);
        return () => { ipcRenderer.off("shortcut", receive); };
    },
    versions: { electron: process.versions.electron, chromium: process.versions.chrome },
    select: site => ipcRenderer.send("select", site),
    navigate: url => ipcRenderer.send("navigate", url),
    command: action => ipcRenderer.send("command", action),
    subscribe(listener) {
        const receive = (_: unknown, state: PageState) => listener(state);
        ipcRenderer.on("state", receive);
        ipcRenderer.send("ready");
        return () => { ipcRenderer.off("state", receive); };
    },
};
contextBridge.exposeInMainWorld("browser", browser);
