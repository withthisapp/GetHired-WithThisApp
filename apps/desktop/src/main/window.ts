/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Window
 */

import { createSettingsStore } from "@get-hired/agent-settings/store";
import { createBrowserWorkspace } from "@get-hired/browser-navigation";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { openCareerStore } from "@get-hired/career-storage";
import { documentRenderer } from "./resume.ts";
import { app, BrowserWindow, safeStorage, type Session } from "electron";
import { join } from "node:path";

import { createTaskHistory } from "./task-history.ts";
import { createViewport } from "./viewport.ts";
import { createPreparation, type Preparation } from "./preparation.ts";
import { openAccounts } from "./accounts.ts";
import { authentication } from "./authentication.ts";
import { createAssistant } from "./assistant.ts";
import { bindShell } from "./ipc/shell.ts";
import { discoveryRoutes } from "./ipc/discovery.ts";
import { resumeRoutes } from "./ipc/resume.ts";
import { careerRoutes } from "./ipc/career.ts";
import { updatesRoutes } from "./ipc/updates.ts";
import { settingsRoutes } from "./ipc/settings.ts";
import { accountsRoutes } from "./ipc/accounts.ts";
import { assistantRoutes } from "./ipc/assistant.ts";
import { browserRoutes } from "./ipc/browser.ts";

export function createDesktopWindow(profile: Session, devURL?: string, beforeModelRequest?: () => void) {
    const icon = devURL ? undefined : join(__dirname, "ui/icon.png");
    if (icon) {
        app.dock?.setIcon(icon);
    }
    const win = new BrowserWindow({
        ...(icon && { icon }),
        title: "Get Hired",
        width: 1370,
        height: 890,
        minWidth: 1024,
        minHeight: 700,
        backgroundColor: "#f7f8fa",
        autoHideMenuBar: true,
        webPreferences: { ...isolatedPreferences, preload: join(__dirname, "preload.cjs") },
    });
    const shell = win.webContents;
    shell.on("will-navigate", (event) => {
        if (!devURL || event.url !== devURL) {
            event.preventDefault();
        }
    });
    shell.setWindowOpenHandler(() => ({ action: "deny" }));

    const ipc = bindShell(win);
    // oxlint-disable-next-line prefer-const -- Workspace callbacks may run before preparation is initialized.
    let preparation: Preparation | undefined;
    const workspace = createBrowserWorkspace(
        profile,
        (view) => {
            assistant.cancel();
            viewport.showView(view);
        },
        (state) => {
            preparation?.focus(state.page?.activeId);
            ipc.emit("state", state);
        },
        join(app.getPath("userData"), "preferences.sqlite"),
    );

    const viewport = createViewport(
        win,
        workspace,
        () => void ipc.emit("shortcut", "focus-address"),
        (id, action) => void ipc.emit("application:action", id, action),
        devURL,
    );
    const { active } = viewport;
    win.on("closed", workspace.close);

    const encryption = {
        async isAsyncEncryptionAvailable() {
            if (!(await safeStorage.isAsyncEncryptionAvailable())) {
                return false;
            }
            return (
                process.platform !== "linux" ||
                !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend())
            );
        },
        encryptStringAsync: (value: string) => safeStorage.encryptStringAsync(value),
        decryptStringAsync: (bytes: Buffer) => safeStorage.decryptStringAsync(bytes),
    };
    const settings = createSettingsStore(app.getPath("userData"), encryption);
    let accounts: ReturnType<typeof openAccounts> | undefined;
    const auth = authentication(
        active,
        () => !win.isDestroyed() && win.isFocused() && win.isVisible(),
        profile,
        () => (accounts ??= openAccounts(join(app.getPath("userData"), "accounts.sqlite"), encryption)),
    );
    let career: ReturnType<typeof openCareerStore> | undefined;
    const getCareer = () => (career ??= openCareerStore(join(app.getPath("userData"), "career.sqlite")));
    function publishTasks() {
        if (!preparation || shell.isDestroyed()) {
            return;
        }
        try {
            ipc.emit("tasks", preparation.state());
        } catch {
            console.warn("Could not read task status.");
        }
    }

    const history = createTaskHistory(win, publishTasks, beforeModelRequest);
    const { pool, getUsage, record } = history;
    function invalidateTasks() {
        pool.invalidate(getCareer().revision());
        publishTasks();
    }
    preparation = createPreparation(
        pool,
        getCareer,
        settings.getKey,
        record,
        active,
        workspace.loadedPages,
        (page, url, snapshot) => {
            void auth
                .onPage(page.id, url, snapshot)
                .then((view) => {
                    if (
                        view &&
                        !shell.isDestroyed() &&
                        active() === page &&
                        !page.isDestroyed() &&
                        page.getURL() === url &&
                        preparation?.snapshot(page) === snapshot
                    ) {
                        ipc.emit("browser:page", page.id, url, view);
                    }
                })
                .catch(() => {
                    console.warn("Could not update the active sign-in state.");
                });
        },
        publishTasks,
        documentRenderer(win),
    );
    const assistant = createAssistant(active, settings.getKey, getCareer, record, pool, preparation, win);

    const workflow = { pool, getCareer, getKey: settings.getKey, record, invalidateTasks };

    const browser = browserRoutes(workspace, active, preparation, viewport.present, viewport.resize);
    const updates = updatesRoutes(ipc, win, pool);
    const tasks = assistantRoutes(ipc, assistant, pool, preparation, getUsage, publishTasks);
    const discovery = discoveryRoutes(ipc, win, getUsage, workflow);
    const resume = resumeRoutes(ipc, win, workflow);
    const profileRoutes = careerRoutes(ipc, workflow);
    ipc.register({
        requests: {
            ...browser.requests,
            ...accountsRoutes(auth).requests,
            ...settingsRoutes(settings, getUsage).requests,
            ...tasks.requests,
            ...discovery.requests,
            ...resume.requests,
            ...profileRoutes.requests,
        },
        commands: {
            ...browser.commands,
            ...updates.commands,
            ...tasks.commands,
            ...discovery.commands,
            ...resume.commands,
            ...profileRoutes.commands,
        },
        snapshots: { ...browser.snapshots, ...updates.snapshots, ...tasks.snapshots },
    });
    win.once("closed", () => {
        preparation.close();

        history.close();
        accounts?.close();
        career?.close();
    });
    if (devURL) {
        void win.loadURL(devURL);
    } else {
        void win.loadFile(join(__dirname, "ui/index.html"));
    }
    return { win, settings, active, getUsage };
}
