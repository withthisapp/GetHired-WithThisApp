/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Scan
 */

import type { Field } from "@get-hired/career-application";
import type { Operation, ControlInteraction } from "./operation.ts";

export type Edit = { field: Field; value: string; url: string; fingerprint: string };

// The isolated world retains DOM identities and trusted edits for one posting.
export function beginScan(operation: Operation, applying: boolean, identityStep: string, posting?: string) {
    const world = globalThis as typeof globalThis & {
        interaction?: ControlInteraction | undefined;
        issues?: WeakMap<Element, string>;
        rejected?: WeakSet<Element>;
        fieldIds?: WeakMap<Element, { id: string; fingerprint: string }> | undefined;
        fieldPosting?: string | undefined;
        answerChanges?: Map<string, unknown>;
        watchedAnswers?: WeakMap<Element, AbortController>;
        listening?: boolean;
        changed?: Map<Element, Edit>;
        watch?:
            | WeakMap<Element, { fingerprint: string; id: string; read?: () => Edit | undefined; clicked?: boolean }>
            | undefined;
    };
    if (world.fieldPosting !== posting) {
        world.fieldPosting = posting;
        world.rejected = new WeakSet();
        world.issues = new WeakMap();
        world.fieldIds = world.watch = undefined;
        world.changed?.clear();
    }
    if (operation.action === "scan" && operation.learn && applying && !world.listening) {
        world.changed = new Map();
        world.listening = true;
        function record(event: Event) {
            const target = event.target;
            if (!event.isTrusted) {
                return;
            }
            // Button groups publish their selection after the click. Record
            // intent only here and verify the selected control on the next scan.
            if (event.type === "click" && target instanceof Element) {
                const button = target.closest("button,[role=radio]:not(input)");
                const choice = button && world.watch?.get(button);
                if (choice && !choice.read) {
                    choice.clicked = true;
                    return;
                }
            }
            if (!(
                target instanceof HTMLInputElement ||
                target instanceof HTMLSelectElement ||
                target instanceof HTMLTextAreaElement
            )) {
                return;
            }
            // A scripted radio click also generates a trusted change. Only the
            // click itself distinguishes it from a user's choice.
            if ((target.type === "radio") !== (event.type === "click")) {
                return;
            }
            const changed = world.changed;
            if (!changed) {
                return;
            }
            changed.delete(target);
            const edit = world.watch?.get(target)?.read?.();
            if (edit && changed.size < 100) {
                changed.set(target, edit);
            }
        }
        document.addEventListener("change", record, true);
        document.addEventListener("click", record, true);
    }
    const learning = operation.action === "scan" && operation.learn && applying;
    const prior = world.watch;
    const learned: { field: Field; value: string }[] = [];
    if (operation.action === "scan" && operation.learn !== undefined) {
        world.watch = learning ? new WeakMap() : undefined;
        // A site can remove the whole step synchronously in its change handler.
        // Keep only edits verified before removal in the same document and posting.
        if (learning) {
            for (const [node, edit] of world.changed ?? []) {
                if (!node.isConnected && edit.url === location.href) {
                    learned.push({ field: edit.field, value: edit.value });
                }
            }
        }
        if (!learning) {
            world.changed?.clear();
        }
    }
    const ids = (world.fieldIds ??= new WeakMap());
    // Grouped questions and uploads are detected in separate passes.
    // Keep DOM references local to this scan to restore page order.
    const nodes = new Map<string, Element>();
    function compare(left: string, right: string) {
        const a = nodes.get(left);
        const b = nodes.get(right);
        if (!a || !b || a === b) {
            return 0;
        }
        return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    }
    let target: Element | undefined;
    function identify(element: Element, fingerprint: string) {
        fingerprint = identityStep + fingerprint;
        let identity = ids.get(element);
        if (identity?.fingerprint !== fingerprint) {
            identity = { id: crypto.randomUUID(), fingerprint };
            ids.set(element, identity);
        }
        if (operation.action === "scan") {
            nodes.set(identity.id, element);
        }
        if (operation.action === "reveal" && identity.id === operation.id) {
            target = element;
        }
        return identity.id;
    }
    const rejected = (world.rejected ??= new WeakSet());

    const issues = (world.issues ??= new WeakMap());
    return { compare, revealTarget: () => target, world, ids, identify, rejected, issues, learning, prior, learned };
}
