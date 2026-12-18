/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Window
 */

import type { UsageEvent } from "@get-hired/agent-settings";
import { createSettingsStore } from "@get-hired/agent-settings/store";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { openCareerStore } from "@get-hired/career-storage";
import { app, BrowserWindow, safeStorage, View, type Session, type WebContentsView } from "electron";
import { join } from "node:path";
import { createPool } from "./pool.ts";
import { createPreparation, type Preparation } from "./preparation.ts";
import { openAccounts } from "./accounts.ts";
import { authentication } from "./authentication.ts";
import { createAssistant } from "./assistant.ts";
import { bindShell } from "./ipc/shell.ts";
import { registerDiscovery } from "./ipc/discovery.ts";
import { registerResume } from "./ipc/resume.ts";
import { registerCareer } from "./ipc/career.ts";
import { registerUpdates } from "./ipc/updates.ts";
import { registerSettings } from "./ipc/settings.ts";
import { registerAccounts } from "./ipc/accounts.ts";
import { registerAssistant } from "./ipc/assistant.ts";
import { registerBrowser } from "./ipc/browser.ts";

export function createDesktopWindow(profile: Session, devURL?: string) {
    const icon = devURL ? undefined : join(__dirname, "ui/icon.png");
    if (icon) app.dock?.setIcon(icon);
    const win = new BrowserWindow({
        icon,
        title: "Get Hired", width: 1370, height: 890, minWidth: 1024, minHeight: 700,
        backgroundColor: "#f7f8fa", autoHideMenuBar: true,
        webPreferences: { ...isolatedPreferences, preload: join(__dirname, "preload.cjs") },
    });
    const shell = win.webContents;
    shell.on("will-navigate", event => {
        if (!devURL || event.url !== devURL) event.preventDefault();
    });
    shell.setWindowOpenHandler(() => ({ action: "deny" }));

    let visible: WebContentsView | undefined;
    let viewport: { left: number; top: number; width: number } | undefined;

    // A native web view would cover an HTML overlay. Clip its right edge
    // on compact windows so opening the panel does not reflow the site.
    const clip = new View();
    let clipped = false;
    function layout() {
        if (!visible || !viewport) return;
        const { width, height } = win.getContentBounds();
        const zoom = shell.getZoomFactor();
        const x = Math.min(width, Math.round(viewport.left * zoom));
        const y = Math.min(height, Math.round(viewport.top * zoom));
        const bounds = { x, y, width: Math.min(width - x, Math.round(viewport.width * zoom)), height: height - y };
        const overlay = bounds.width < 760 * zoom && width - x - bounds.width > 200 * zoom;
        if (overlay !== clipped) {
            if (clipped) {
                clip.removeChildView(visible);
                win.contentView.removeChildView(clip);
                win.contentView.addChildView(visible);
            } else {
                win.contentView.removeChildView(visible);
                clip.addChildView(visible);
                win.contentView.addChildView(clip);
            }
            clipped = overlay;
        }
        if (overlay) clip.setBounds(bounds);
        visible.setBounds(overlay ? { x: 0, y: 0, width: width - x, height: height - y } : bounds);
    }

    function shortcut(event: Electron.Event, input: Electron.Input) {
        const primary = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
        if (!primary || input.type !== "keyDown" || input.alt || input.shift || input.isComposing) return;
        if ((input.code === "KeyL" && (visible || workspace.inEnvironment())) ||
            (input.code === "KeyT" && workspace.inEnvironment())) {
            shell.focus();
            shell.send("shortcut", "focus-address");
        } else if (input.code === "Backslash") {
            if (!input.isAutoRepeat) workspace.toggleSidebar();
        } else if (input.code === "KeyR" && visible) {
            workspace.command("reload");
        } else if (input.code === "KeyW" && visible) {
            if (!input.isAutoRepeat) workspace.command("close");
        } else if (input.code === "KeyT" || /^Digit[1-9]$/.test(input.code)) {
            if (!input.isAutoRepeat) {
                if (input.code === "KeyT") workspace.show("Environment");
                else workspace.selectNumber(Number(input.code.slice(-1)));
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
            if (clipped) {
                clip.removeChildView(visible);
                win.contentView.removeChildView(clip);
                clipped = false;
            } else win.contentView.removeChildView(visible);
        }
        visible = view;
        if (visible) {
            visible.webContents.on("before-input-event", shortcut);
            win.contentView.addChildView(visible);
            layout();
        } else {
            shell.focus();
        }
    }

    let preparation: Preparation | undefined;
    const workspace = createBrowserWorkspace(profile, showView, state => {
        preparation?.focus(state.page?.activeId);
        if (!shell.isDestroyed()) shell.send("state", state);
    }, join(app.getPath("userData"), "preferences.sqlite"));
    win.on("resize", layout);
    win.on("closed", workspace.close);

    const ipc = bindShell(win);
    const encryption = {
        async isAsyncEncryptionAvailable() {
            if (!await safeStorage.isAsyncEncryptionAvailable()) return false;
            return process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend());
        },
        encryptStringAsync: (value: string) => safeStorage.encryptStringAsync(value),
        decryptStringAsync: (bytes: Buffer) => safeStorage.decryptStringAsync(bytes),
    };
    const settings = createSettingsStore(app.getPath("userData"), encryption);
    let accounts: ReturnType<typeof openAccounts> | undefined;
    const auth = authentication(() => visible?.webContents, () => !win.isDestroyed() && win.isFocused() && win.isVisible(),
        profile, () => accounts ??= openAccounts(join(app.getPath("userData"), "accounts.sqlite"), encryption));
    let career: ReturnType<typeof openCareerStore> | undefined;
    const getCareer = () => career ??= openCareerStore(join(app.getPath("userData"), "career.sqlite"));
    let usage: ReturnType<typeof openUsageStore> | undefined;
    const getUsage = () => usage ??= openUsageStore(join(app.getPath("userData"), "operations.sqlite"));
    function record(event: UsageEvent) {
        if (win.isDestroyed()) return;
        pool.record(event.taskId, event.status);
        try { getUsage().record(event); }
        catch { console.warn("Could not record AI usage."); }
    }
    function publishTasks() {
        if (!preparation || shell.isDestroyed()) return;
        try { shell.send("tasks", preparation.state()); }
        catch { console.warn("Could not read task status."); }
    }
    function recoverTasks() {
        try { return getUsage().recoverTasks(); }
        catch { console.warn("Could not restore task settings."); }
    }
    const saved = recoverTasks();
    const pool = createPool(item => {
        try { if (item) getUsage().saveTask(item); }
        catch { console.warn("Could not save task progress."); }
        publishTasks();
    }, saved?.limit, saved?.paused, saved?.history);

    function invalidateTasks() {
        const store = getCareer();
        pool.invalidate(store.revision(), store.preferences().prepare);
        publishTasks();
    }
    preparation = createPreparation(pool, getCareer, settings.getKey, record, () => visible?.webContents,
        workspace.loadedPages, (page, url, snapshot) => {
            void auth.onPage(page.id, url, snapshot).then(view => {
                if (view && !shell.isDestroyed() && visible?.webContents === page && !page.isDestroyed() &&
                    page.getURL() === url && preparation?.snapshot(page) === snapshot) shell.send("browser:page", page.id, url, view);
            }).catch(() => { console.warn("Could not update the active sign-in state."); });
        }, publishTasks);
    const assistant = createAssistant(() => visible?.webContents, settings.getKey, getCareer, record, pool, preparation, win);

    const workflow = { pool, getCareer, getKey: settings.getKey, record, invalidateTasks };
    registerBrowser(ipc, workspace, () => visible?.webContents, preparation, next => {
        viewport = next;
        layout();
    });
    registerAccounts(ipc, auth);
    registerSettings(ipc, settings, getUsage);
    registerUpdates(ipc, win, pool);
    registerAssistant(ipc, assistant, pool, preparation, getUsage, publishTasks);
    registerDiscovery(ipc, win, getUsage, workflow);
    registerResume(ipc, win, workflow);
    registerCareer(ipc, workflow);
    win.once("closed", () => {
        preparation?.close();
        pool.close();
        accounts?.close();
        usage?.close();
        career?.close();
    });
    if (devURL) void win.loadURL(devURL);
    else void win.loadFile(join(__dirname, "ui/index.html"));
}
