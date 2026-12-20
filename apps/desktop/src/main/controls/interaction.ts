/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Interaction
 */

import type { ControlRuntime } from "./runtime.ts";
import type { MenuInteraction } from "./operation.ts";

// Keep DOM references and search text inside this frame. A one-use token
// returns control to the main process before the next side effect.
export async function advanceMenu(runtime: ControlRuntime, start?: Pick<MenuInteraction, "element" | "iterator">) {
    const { world, operation, identityStep, posting } = runtime;
    let pending = world.menu;
    if (start) {
        if (pending) {
            return false;
        }
        pending = { token: "", step: identityStep, posting, ...start, timer: 0 };
    } else if (operation.action !== "resumeMenu" || !pending || pending.token !== operation.token) {
        return false;
    }
    window.clearTimeout(pending.timer);
    pending.token = "";
    if (
        (operation.action === "resumeMenu" && operation.cancel) ||
        pending.step !== identityStep ||
        pending.posting !== posting
    ) {
        world.menu = undefined;
        await pending.iterator.return(false);
        return false;
    }
    world.menu = pending;
    let sample;
    try {
        const result = await pending.iterator.next(operation.action === "resumeMenu" ? operation.decision : undefined);
        if (result.done) {
            return result.value;
        }
        sample = result.value;
        pending.token = crypto.randomUUID();
    } finally {
        if (!pending.token) {
            world.menu = undefined;
        }
    }
    pending.timer = window.setTimeout(
        () => {
            if (world.menu === pending) {
                world.menu = undefined;
                void pending.iterator.return(false);
            }
        },
        sample ? 12000 : 5000,
    );
    return { menu: pending.token, sample };
}
