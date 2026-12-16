/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Window
 */

import { createSettingsStore } from "@get-hired/agent-settings/store";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import type { Command, TabAction } from "@get-hired/browser-core";
import { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import type { CareerResult } from "@get-hired/career-profile";
import { openCareerStore } from "@get-hired/career-storage";
import { app, BrowserWindow, ipcMain, safeStorage, type IpcMainInvokeEvent, type Session, type WebContentsView } from "electron";
import { join } from "node:path";
import { createAssistant } from "./assistant.ts";

export function createDesktopWindow(profile: Session) {
    const icon = join(__dirname, "ui/icon.png");
    app.dock?.setIcon(icon);
    const win = new BrowserWindow({
        icon,
        title: "Get Hired", width: 1370, height: 890, minWidth: 1024, minHeight: 700,
        backgroundColor: "#f7f8fa", autoHideMenuBar: true,
        webPreferences: { ...isolatedPreferences, preload: join(__dirname, "preload.cjs") },
    });
    const shell = win.webContents;
    shell.on("will-navigate", event => event.preventDefault());
    shell.setWindowOpenHandler(() => ({ action: "deny" }));

    let visible: WebContentsView | undefined;
    let viewport: { left: number; top: number; width: number } | undefined;

    function layout() {
        if (!visible || !viewport) return;
        const { width, height } = win.getContentBounds();
        const zoom = shell.getZoomFactor();
        const x = Math.min(width, Math.round(viewport.left * zoom));
        const y = Math.min(height, Math.round(viewport.top * zoom));
        visible.setBounds({ x, y, width: Math.min(width - x, Math.round(viewport.width * zoom)), height: height - y });
    }

    function shortcut(event: Electron.Event, input: Electron.Input) {
        const primary = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
        if (!primary || input.type !== "keyDown" || input.alt || input.shift || input.isComposing) return;
        if (input.code === "KeyL" && visible) {
            shell.focus();
            shell.send("shortcut", "focus-address");
        } else if (input.code === "Backslash") {
            if (!input.isAutoRepeat) shell.send("shortcut", "toggle-sidebar");
        } else if (input.code === "KeyR" && visible) {
            workspace.command("reload");
        } else if (input.code === "KeyW" && visible) {
            if (!input.isAutoRepeat) workspace.command("close");
        } else if (input.code === "KeyT" || /^Digit[1-9]$/.test(input.code)) {
            if (!input.isAutoRepeat) {
                if (input.code === "KeyT") workspace.tab({ action: "new" });
                else workspace.selectNumber(Number(input.code.slice(-1)));
                shell.send("shortcut", "show-browser");
            }
        } else {
            return;
        }
        event.preventDefault();
    }
    shell.on("before-input-event", shortcut);

    function showView(view: WebContentsView | undefined) {
        assistant.cancel();
        if (visible) {
            // A closed page may have released its web contents before the view is detached.
            const contents = visible.webContents;
            if (contents && !contents.isDestroyed()) contents.off("before-input-event", shortcut);
            win.contentView.removeChildView(visible);
        }
        visible = view;
        if (visible) {
            visible.webContents.on("before-input-event", shortcut);
            win.contentView.addChildView(visible);
            layout();
        }
    }

    const workspace = createBrowserWorkspace(profile, showView, state => {
        if (!shell.isDestroyed()) shell.send("state", state);
    });
    win.on("resize", layout);
    win.on("closed", workspace.close);

    function trusted(event: Electron.IpcMainEvent | IpcMainInvokeEvent) {
        return event.sender === shell && event.senderFrame === shell.mainFrame;
    }

    const settings = createSettingsStore(app.getPath("userData"), {
        async isAsyncEncryptionAvailable() {
            if (!await safeStorage.isAsyncEncryptionAvailable()) return false;
            return process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend());
        },
        encryptStringAsync: value => safeStorage.encryptStringAsync(value),
        decryptStringAsync: bytes => safeStorage.decryptStringAsync(bytes),
    });
    ipcMain.handle("ai:settings", (event, request) => trusted(event)
        ? settings(request) : { state: "error", reason: "storage" });

    let career: ReturnType<typeof openCareerStore> | undefined;
    const getCareer = () => career ??= openCareerStore(join(app.getPath("userData"), "career.sqlite"));
    let usage: ReturnType<typeof openUsageStore> | undefined;
    const getUsage = () => usage ??= openUsageStore(join(app.getPath("userData"), "operations.sqlite"));
    ipcMain.handle("ai:usage", (event, since) => {
        if (!trusted(event) || !Number.isSafeInteger(since) || since < 0) return null;
        try { return getUsage().summary(since); }
        catch { return null; }
    });
    const assistant = createAssistant(() => visible?.webContents, settings.getKey, () => getCareer().read(), event => {
        if (win.isDestroyed()) return;
        try { getUsage().record(event); }
        catch { console.warn("Could not record AI usage."); }
    });
    ipcMain.handle("assistant:run", (event, request) => trusted(event)
        ? assistant.run(request) : { kind: "error", message: "Unavailable" });
    ipcMain.on("assistant:cancel", event => { if (trusted(event)) assistant.cancel(); });

    function accessCareer(event: IpcMainInvokeEvent, update?: unknown): CareerResult {
        if (!trusted(event)) return { ok: false, reason: "unavailable" };
        try {
            return update === undefined ? { ok: true, profile: getCareer().read() } : getCareer().update(update);
        } catch {
            return { ok: false, reason: "unavailable" };
        }
    }
    ipcMain.handle("career:read-details", (event, legacy) => {
        if (!trusted(event)) return null;
        try { return getCareer().readDetails(legacy); }
        catch { return null; }
    });
    ipcMain.handle("career:save-details", (event, details) => {
        if (!trusted(event)) return false;
        try { getCareer().saveDetails(details); return true; }
        catch { return false; }
    });
    ipcMain.handle("career:read", event => accessCareer(event));
    ipcMain.handle("career:update", (event, update) => accessCareer(event, update ?? null));
    win.once("closed", () => {
        assistant.cancel();
        ipcMain.removeHandler("assistant:run");
        ipcMain.removeHandler("ai:settings");
        ipcMain.removeHandler("career:read-details");
        ipcMain.removeHandler("career:save-details");
        ipcMain.removeHandler("career:read");
        ipcMain.removeHandler("career:update");
        ipcMain.removeHandler("ai:usage");
        usage?.close();
        career?.close();
    });

    ipcMain.on("viewport", (event, left: number, top: number, width: number) => {
        if (!trusted(event) || !Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0) return;
        if (!Number.isFinite(width) || width < 0) return;
        viewport = { left, top, width };
        layout();
    });
    ipcMain.on("browsing", (event, visible: boolean) => {
        if (trusted(event) && typeof visible === "boolean") workspace.setBrowsing(visible);
    });
    ipcMain.on("tab", (event, action: TabAction) => {
        if (trusted(event) && action) workspace.tab(action);
    });
    ipcMain.on("navigate", (event, input: string) => {
        if (trusted(event)) workspace.navigate(input);
    });
    ipcMain.on("command", (event, command: Command) => {
        if (trusted(event)) workspace.command(command);
    });
    void win.loadFile(join(__dirname, "ui/index.html"));
}
