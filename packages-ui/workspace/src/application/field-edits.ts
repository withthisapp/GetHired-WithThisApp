/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Field Edits
 */

import type { Remember } from "@get-hired/career-application";
import type { ApplicationDraft, UpdateDraft } from "./state.ts";

export function fieldEdits(
    id: string,
    { remember, memory, edits }: Pick<ApplicationDraft, "remember" | "memory" | "edits">,
    update: UpdateDraft,
) {
    function setRemember(scope?: Remember) {
        update({ remember: { ...remember, [id]: scope }, memory: { ...memory, [id]: {} } });
    }
    function setOptions(options: ApplicationDraft["memory"][string]) {
        update({ memory: { ...memory, [id]: { ...memory[id], ...options } } });
    }
    function setEdit(text: string, generated = false) {
        // An explicit undefined scope means “use once”. Generated text must
        // never inherit automatic saving or an earlier replacement consent.
        const patch: Partial<ApplicationDraft> = {
            edits: { ...edits, [id]: text },
            memory: { ...memory, [id]: { ...memory[id], replace: undefined } },
        };
        if (generated) {
            patch.remember = { ...remember, [id]: undefined };
        }
        update(patch);
    }
    function createRule() {
        const next = { ...remember };
        delete next[id];
        update({ remember: next });
    }
    return { setRemember, setOptions, setEdit, createRule };
}
export type FieldEdits = ReturnType<typeof fieldEdits>;
