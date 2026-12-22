/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Interaction
 */

import type { ControlRuntime } from "./runtime.ts";
import type { ControlInteraction } from "./operation.ts";

// Keep DOM references and field state inside this frame. A one-use token
// returns control to the main process before the next side effect.
export async function advanceInteraction(
    runtime: ControlRuntime,
    start?: Pick<ControlInteraction, "element" | "iterator">,
) {
    const { world, operation, identityStep, posting } = runtime;
    let pending = world.interaction;
    if (start) {
        if (pending) {
            return false;
        }
        pending = { token: "", step: identityStep, posting, ...start, timer: 0 };
    } else if (operation.action !== "resumeInteraction" || !pending || pending.token !== operation.token) {
        return false;
    }
    window.clearTimeout(pending.timer);
    pending.token = "";
    if (
        (operation.action === "resumeInteraction" && operation.cancel) ||
        pending.step !== identityStep ||
        pending.posting !== posting
    ) {
        world.interaction = undefined;
        await pending.iterator.return(false);
        return false;
    }
    world.interaction = pending;
    let sample;
    try {
        const result = await pending.iterator.next(
            operation.action === "resumeInteraction" ? operation.decision : undefined,
        );
        if (result.done) {
            return result.value;
        }
        sample = result.value;
        pending.token = crypto.randomUUID();
    } finally {
        if (!pending.token) {
            world.interaction = undefined;
        }
    }
    pending.timer = window.setTimeout(
        () => {
            if (world.interaction === pending) {
                world.interaction = undefined;
                void pending.iterator.return(false);
            }
        },
        sample ? 12000 : 5000,
    );
    return sample && "dateKey" in sample
        ? { interaction: pending.token, dateKey: sample.dateKey }
        : { interaction: pending.token, sample };
}
