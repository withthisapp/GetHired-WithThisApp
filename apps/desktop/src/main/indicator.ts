/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Indicator
 */

import type { ApplicationAction, ApplicationIndicator } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { WebContentsView, type BrowserWindow, type Rectangle } from "electron";
import { join } from "node:path";

function allowed(state: ApplicationIndicator, command: unknown): command is ApplicationAction {
    if (typeof command === "string") {
        return ["expand", "collapse", "pause", "retry", "details"].includes(command);
    }
    if (!state.expanded || state.pending || !command || typeof command !== "object" || !("action" in command)) {
        return false;
    }
    const rows = new Map(state.questions.map((q) => [q.key, q]));
    if (command.action === "locate") {
        return "key" in command && typeof command.key === "string" && rows.has(command.key);
    }
    if (
        command.action !== "fill" ||
        !("answers" in command) ||
        !Array.isArray(command.answers) ||
        command.answers.length < 1 ||
        command.answers.length > rows.size
    ) {
        return false;
    }
    return command.answers.every((answer: unknown) => {
        if (
            !answer ||
            typeof answer !== "object" ||
            !("key" in answer) ||
            typeof answer.key !== "string" ||
            !("value" in answer) ||
            !("remember" in answer)
        ) {
            return false;
        }
        const editor = rows.get(answer.key)?.editor;
        if (
            !editor ||
            typeof answer.value !== "string" ||
            !answer.value.trim() ||
            answer.value.length > editor.limit ||
            (editor.options && !editor.options.includes(answer.value)) ||
            typeof answer.remember !== "boolean" ||
            (answer.remember && !editor.remember)
        ) {
            return false;
        }
        rows.delete(answer.key);
        return true;
    });
}

// Keep the hit area small. An HTML overlay in the shell would be behind
// the site's native view, and a full-window transparent view eats clicks.
export function createIndicator(
    win: BrowserWindow,
    act: (action: ApplicationAction) => void,
    shortcut: (event: Electron.Event, input: Electron.Input) => void,
    devURL?: string,
) {
    const view = new WebContentsView({
        webPreferences: {
            ...isolatedPreferences,
            partition: "application-indicator",
            preload: join(__dirname, "preload.cjs"),
            additionalArguments: ["--application-indicator"],
        },
    });
    const ui = view.webContents;
    view.setBackgroundColor("#00000000");
    view.setVisible(false);
    ui.setWindowOpenHandler(() => ({ action: "deny" }));
    ui.on("will-navigate", (event) => void event.preventDefault());
    ui.on("before-input-event", shortcut);
    let ready = false;
    let revision = 0;
    let state: ApplicationIndicator | undefined;
    function publish() {
        if (ready && state && !ui.isDestroyed()) {
            ui.send("indicator:state", state, revision);
            view.setVisible(true);
        }
    }
    ui.ipc.on("indicator:ready", (event) => {
        if (event.senderFrame === ui.mainFrame) {
            ready = true;
            publish();
            if (state) {
                act("indicator-ready");
            }
        }
    });
    ui.on("render-process-gone", () => {
        ready = false;
        view.setVisible(false);
        if (state) {
            act("indicator-unavailable");
        }
    });
    ui.ipc.on("indicator:act", (event, version: number, action: unknown) => {
        if (event.senderFrame === ui.mainFrame && state && version === revision && allowed(state, action)) {
            act(action);
        }
    });
    const loaded = devURL
        ? ui.loadURL(new URL("indicator.html", devURL).href)
        : ui.loadFile(join(__dirname, "ui/indicator.html"));
    void loaded.catch(() => {
        if (!ui.isDestroyed()) {
            console.warn("Could not load the application indicator.");
        }
    });
    win.once("closed", () => {
        if (!ui.isDestroyed()) {
            ui.close();
        }
    });
    function layout(bounds: Rectangle) {
        if (!state) {
            return;
        }
        const list = state.questions.length > 0 || (state.expanded && !!state.message);
        const expanded = Math.min(368, Math.max(320, Math.floor(bounds.width * 0.48)));
        const compact = /^\d+ left$/.test(state.title) && !state.action ? 138 : 174;
        let height = state.expanded ? 70 : 60;
        if (list) {
            const rows = state.questions.reduce((size, q) => size + (q.editor ? 78 : 52), 0);
            const footer = state.questions.some((q) => q.editor) ? 64 : 0;
            height = Math.min(548, height + rows + footer + (state.message ? 66 : 0));
        }
        const width = Math.min(bounds.width, state.expanded ? expanded : compact + (state.action ? 44 : 0));
        view.setBounds({
            x: bounds.x + Math.max(0, bounds.width - width - 16),
            y: bounds.y,
            width,
            height: Math.min(height, bounds.height),
        });
    }
    function show(next: ApplicationIndicator | undefined, bounds: Rectangle) {
        const first = !state;
        revision++;
        state = next;
        if (!state) {
            if (ready && !ui.isDestroyed()) {
                ui.send("indicator:state", null, revision);
            }
            view.setVisible(false);
            return;
        }
        layout(bounds);
        publish();
        if (ready && first) {
            act("indicator-ready");
        }
    }
    return { view, show, layout };
}
