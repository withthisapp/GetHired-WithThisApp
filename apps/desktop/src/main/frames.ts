/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Frames
 */

import type { WebContents } from "electron";

// WebFrameMain only exposes main-world evaluation. Use a dedicated isolated
// world for direct child frames, including Chromium's out-of-process frames.
type Target = { sessionId: string; targetInfo: { targetId: string; type: string } };
const sessions = new WeakMap<WebContents, Map<string, string>>();

// Only open a menu in the frame that just confirmed its empty, focused input.
export async function pressMenuArrow(contents: WebContents, url: string) {
    const focused = contents.focusedFrame;
    if (!focused || focused.url !== url) {
        return false;
    }
    if (focused === contents.mainFrame) {
        contents.focus();
        contents.sendInputEvent({ type: "keyDown", keyCode: "Down" });
        contents.sendInputEvent({ type: "keyUp", keyCode: "Down" });
        return true;
    }
    // Native window events can miss an out-of-process iframe. Reuse the
    // Chromium connection that inspected this direct child.
    if (focused.parent !== contents.mainFrame || !sessions.has(contents)) {
        return false;
    }
    const arrow = { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 };
    await contents.debugger.sendCommand("Input.dispatchKeyEvent", { ...arrow, type: "rawKeyDown" });
    await contents.debugger.sendCommand("Input.dispatchKeyEvent", { ...arrow, type: "keyUp" });
    return true;
}

async function attach(contents: WebContents) {
    const client = contents.debugger;
    const current = sessions.get(contents);
    if (current) {
        return current;
    }
    if (client.isAttached()) {
        throw new Error("Debugger in use");
    }
    client.attach();
    const frames = new Map<string, string>();
    sessions.set(contents, frames);
    function track(_event: Electron.Event, method: string, data: Target) {
        if (method === "Target.attachedToTarget" && data.targetInfo.type === "iframe") {
            frames.set(data.targetInfo.targetId, data.sessionId);
        } else if (method === "Target.detachedFromTarget") {
            for (const [key, id] of frames) {
                if (id === data.sessionId) {
                    frames.delete(key);
                }
            }
        }
    }
    client.on("message", track);
    client.once("detach", () => {
        sessions.delete(contents);
        client.off("message", track);
    });
    await client.sendCommand("Target.setAutoAttach", {
        autoAttach: true,
        waitForDebuggerOnStart: false,
        flatten: true,
        filter: [{ type: "iframe" }, { exclude: true }],
    });
    return frames;
}

export async function inspectChild(contents: WebContents, parent: string, url: string, expression: string) {
    const frames = await attach(contents);
    const client = contents.debugger;
    const children = contents.mainFrame.frames.filter((child) => child.url === url);
    if (children.length !== 1) {
        return null;
    }
    type Frame = { frame: { id: string; url: string; urlFragment?: string; parentId?: string }; childFrames?: Frame[] };
    const tree = async (session?: string): Promise<Frame> =>
        (await client.sendCommand("Page.getFrameTree", {}, session)).frameTree;
    const root = await tree();
    const matches = (item: Frame) =>
        item.frame.url + (item.frame.urlFragment ?? "") === url && item.frame.parentId === root.frame.id;
    let child = root.childFrames?.find(matches);
    if (!child) {
        for (const id of frames.values()) {
            const candidate = await tree(id).catch(() => undefined);
            if (candidate && matches(candidate)) {
                child = candidate;
                break;
            }
        }
    }
    if (!child) {
        return null;
    }
    const frameId = child.frame.id;
    const session = frames.get(frameId);
    const { executionContextId } = await client.sendCommand(
        "Page.createIsolatedWorld",
        { frameId, worldName: "get-hired-application" },
        session,
    );
    if (contents.getURL() !== parent || contents.isLoadingMainFrame() || children[0]?.url !== url) {
        return null;
    }
    const { result, exceptionDetails } = await client.sendCommand(
        "Runtime.evaluate",
        {
            expression,
            contextId: executionContextId,
            returnByValue: true,
            awaitPromise: true,
        },
        session,
    );
    return exceptionDetails ? null : result.value;
}
