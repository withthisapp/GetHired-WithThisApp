/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Window
 */

import { discover, discoverLocally, extractResume } from "@get-hired/agent-assistant/import";
import { AssistantError } from "@get-hired/agent-assistant/service";
import { checkProfile } from "@get-hired/agent-assistant/profile";
import type { UsageEvent } from "@get-hired/agent-settings";
import { folderSchema, reviewLimit, reviewSources, type ImportResult } from "@get-hired/career-profile/import";
import { localDraft } from "@get-hired/career-profile/local";
import { createSettingsStore } from "@get-hired/agent-settings/store";
import { openUsageStore } from "@get-hired/agent-settings/usage";
import type { Command, TabAction } from "@get-hired/browser-core";
import { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { profileCheckSchema, type CareerResult, type ProfileCheckResult } from "@get-hired/career-profile";
import { openCareerStore } from "@get-hired/career-storage";
import { app, BrowserWindow, ipcMain, safeStorage, type IpcMainInvokeEvent, type Session, type WebContentsView } from "electron";
import { createHash } from "node:crypto";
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
            win.contentView.removeChildView(visible);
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

    const workspace = createBrowserWorkspace(profile, showView, state => {
        if (!shell.isDestroyed()) shell.send("state", state);
    }, join(app.getPath("userData"), "preferences.sqlite"));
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
    function record(event: UsageEvent) {
        if (win.isDestroyed()) return;
        try { getUsage().record(event); }
        catch { console.warn("Could not record AI usage."); }
    }
    const assistant = createAssistant(() => visible?.webContents, settings.getKey, getCareer, record);
    let importing: AbortController | undefined;
    const unavailable = { ok: false, message: "Could not access the local review. Try again." } as const;
    ipcMain.handle("resume:pending", (event): ImportResult => {
        if (!trusted(event)) return unavailable;
        try { return { ok: true, review: getCareer().pendingImport() }; }
        catch { return unavailable; }
    });
    ipcMain.handle("resume:import", async (event, input, mode): Promise<ImportResult> => {
        if (!trusted(event) || importing) return unavailable;
        importing = new AbortController();
        const { signal } = importing;
        try {
            const pending = getCareer().pendingImport();
            if (pending) return { ok: true, review: pending };
            if (mode === "local") return { ok: true, review: getCareer().stageImport(localDraft(input)) };
            if (mode !== "send-preview-to-openai") return unavailable;
            const key = await settings.getKey();
            if (!key) throw new AssistantError("Save or unlock your OpenAI API key in Settings first.");
            const draft = await extractResume({ key, signal, record }, input);
            signal.throwIfAborted();
            return { ok: true, review: getCareer().stageImport(draft) };
        } catch (error) {
            return { ok: false, message: signal.aborted ? "Import cancelled." : error instanceof AssistantError ?
                error.message : "Could not prepare a review. Check the resume text and try again." };
        } finally {
            importing = undefined;
        }
    });
    ipcMain.handle("resume:reviewed", (event, hashes) => {
        if (!trusted(event) || !Array.isArray(hashes) || hashes.length > 40 ||
            !hashes.every(h => typeof h === "string" && /^[0-9a-f]{64}$/.test(h))) return [];
        try { return getUsage().reviewed(hashes); }
        catch { return []; }
    });
    ipcMain.handle("resume:folder", async (event, input, mode): Promise<ImportResult> => {
        if (!trusted(event) || importing || (mode !== "local" && mode !== "send-selected-previews-to-openai")) {
            return unavailable;
        }
        const parsed = folderSchema.safeParse(input);
        if (!parsed.success) return { ok: false, message: "Check the selected files and text limits." };
        const { previous, documents } = parsed.data;
        importing = new AbortController();
        const { signal } = importing;
        try {
            const pending = getCareer().pendingImport()?.draft;
            const sources = pending ? reviewSources(pending) : [];
            if ((pending?.id ?? null) !== previous || sources.length + documents.length > reviewLimit) {
                return { ok: false, message: "The review changed or is full. Reopen the review before adding files." };
            }
            const hashes = new Map(documents.map(doc => [doc.file,
                createHash("sha256").update(JSON.stringify(doc.pages)).digest("hex")]));
            if (hashes.size !== documents.length || new Set(hashes.values()).size !== documents.length ||
                sources.some(s => s.fingerprint && [...hashes.values()].includes(s.fingerprint))) {
                return { ok: false, message: "Remove identical documents or files already in this review." };
            }
            let suggestions;
            if (mode === "send-selected-previews-to-openai") {
                const key = await settings.getKey();
                signal.throwIfAborted();
                if (!key) throw new AssistantError("Save or unlock your OpenAI API key in Settings first.");
                suggestions = await discover({ key, signal, record }, documents);
                signal.throwIfAborted();
            } else {
                suggestions = discoverLocally(documents);
            }
            const { drafts, omitted } = suggestions;
            if (!drafts.length) return { ok: false, message: "No supported details found. Check the previews and try again." };
            for (const draft of drafts) draft.fingerprint = hashes.get(draft.file);
            return { ok: true, review: getCareer().mergeImport(previous, drafts, omitted) };
        } catch (error) {
            return { ok: false, message: signal.aborted ? "Discovery cancelled. Your previous review is unchanged." :
                error instanceof AssistantError ? error.message :
                "Could not prepare suggestions. Your previous review is unchanged." };
        } finally {
            importing = undefined;
        }
    });
    ipcMain.handle("resume:cancel", event => { if (trusted(event)) importing?.abort(); });
    ipcMain.handle("resume:discard", (event, id) => {
        try { return trusted(event) && getCareer().discardImport(id); }
        catch { return false; }
    });
    ipcMain.handle("resume:confirm", (event, decision) => {
        const failure = { ok: false, reason: "unavailable" };
        if (!trusted(event)) return failure;
        try {
            const result = getCareer().confirmImport(decision);
            if (result.ok && result.fingerprints?.length) {
                try { getUsage().remember(result.fingerprints); }
                catch { console.warn("Could not update the local discovery history."); }
            }
            return result;
        } catch { return failure; }
    });
    let checking: AbortController | undefined;
    ipcMain.handle("career:check-profile", async (event, raw): Promise<ProfileCheckResult> => {
        const input = profileCheckSchema.safeParse(raw);
        if (!trusted(event) || !input.success) return { ok: false, message: "Invalid profile selection." };
        const controller = new AbortController();
        if (input.data.mode !== "local") {
            if (checking) return { ok: false, message: "A profile check is already running." };
            checking = controller;
        }
        try {
            const store = getCareer();
            const profile = store.read();
            const check = () => {
                if (store.revision() !== profile.revision) throw new AssistantError("Profile changed. Reload it and try again.");
            };
            const questions = await checkProfile({ key: settings.getKey, signal: controller.signal, record, check }, profile, input.data);
            return { ok: true, questions };
        } catch (error) {
            return { ok: false, message: controller.signal.aborted ? "Profile check cancelled." :
                error instanceof AssistantError ? error.message : "Could not check this profile. Try again." };
        } finally {
            if (checking === controller) checking = undefined;
        }
    });
    ipcMain.handle("career:cancel-check", event => { if (trusted(event)) checking?.abort(); });
    shell.on("did-start-loading", () => {
        importing?.abort();
        checking?.abort();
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
        importing?.abort();
        checking?.abort();
        ipcMain.removeHandler("career:check-profile");
        ipcMain.removeHandler("career:cancel-check");
        for (const name of ["pending", "import", "cancel", "discard", "confirm", "folder", "reviewed"]) ipcMain.removeHandler("resume:" + name);
        ipcMain.removeHandler("assistant:run");
        ipcMain.removeHandler("ai:settings");
        ipcMain.removeHandler("career:read-details");
        ipcMain.removeHandler("career:save-details");
        ipcMain.removeHandler("career:read");
        ipcMain.removeHandler("career:update");
        ipcMain.removeHandler("ai:usage");
        ipcMain.removeHandler("workspace:read-shortcuts");
        ipcMain.removeHandler("workspace:save-shortcuts");
        usage?.close();
        career?.close();
    });

    ipcMain.on("viewport", (event, left: number, top: number, width: number) => {
        if (!trusted(event) || !Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0) return;
        if (!Number.isFinite(width) || width < 0) return;
        viewport = { left, top, width };
        layout();
    });
    ipcMain.handle("workspace:read-shortcuts", event => trusted(event) ? workspace.readShortcuts() : null);
    ipcMain.handle("workspace:save-shortcuts", (event, sites) => trusted(event) && workspace.saveShortcuts(sites));
    ipcMain.on("workspace:subscribe", event => {
        if (trusted(event)) workspace.display();
    });
    ipcMain.on("workspace:show", (event, screen) => {
        if (trusted(event)) workspace.show(screen);
    });
    ipcMain.on("workspace:toggle-sidebar", event => {
        if (trusted(event)) workspace.toggleSidebar();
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
