/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Controls
 * @description Candidates
 */

import type { Control } from "./runtime.ts";
import type { createMenus } from "./menus.ts";

// All candidate evidence stays in the originating frame. For a virtual
// list, one visible match is insufficient until we have seen every row.
export async function* findCandidate(
    menus: ReturnType<typeof createMenus>,
    element: Control,
    matches: (text: string) => boolean,
    valid: () => boolean,
    settle: () => Promise<boolean>,
) {
    const { popup, text, menuItems, virtual } = menus;
    const choices = () =>
        menuItems(element).filter((item) => !item.matches("[role=treeitem][aria-expanded]") && matches(text(item)));
    const current = () => {
        const results = choices();
        return results.length > 1 ? "Multiple options match. Choose one on the site." : results[0];
    };
    const scope = popup(element);
    if (!scope) {
        return;
    }
    const partial = "Only part of this list is available. Choose on the site.";
    const changed = "The available choices changed. Review this field.";
    if (scope.matches("[role=tree]")) {
        for (let i = 0; i < 8; i++) {
            const branch = menuItems(element).find((node) => node.matches("[role=treeitem][aria-expanded=false]"));
            if (!branch) {
                return current();
            }
            // Never expand a node whose action could itself select an answer.
            if (branch.matches("[aria-selected],[aria-checked],[data-value]")) {
                return partial;
            }
            yield;
            if (!valid() || !menuItems(element).includes(branch) || !branch.matches("[aria-expanded=false]")) {
                return changed;
            }
            branch.click();
            if (!(await settle()) || !valid() || branch.matches("[aria-expanded=false]")) {
                return changed;
            }
        }
        return partial;
    }
    if (!virtual(element)) {
        return current();
    }
    const size = Number(
        scope.getAttribute("aria-setsize") ||
            scope.getAttribute("aria-rowcount") ||
            menuItems(element)[0]?.getAttribute("aria-setsize"),
    );
    if (!Number.isInteger(size) || size < 1 || size > 500) {
        return partial;
    }
    const rows = new Map<number, string>();
    let target: { index: number; top: number } | undefined;
    let top = 0;
    const position = (item: HTMLElement) =>
        Number(
            item.getAttribute("aria-posinset") ??
                (item.dataset.virtualIndex === undefined ? 0 : Number(item.dataset.virtualIndex) + 1),
        );
    const signature = (item: HTMLElement) => JSON.stringify([text(item), item.dataset.value]);
    for (let page = 0; page < 24; page++) {
        if (scope.scrollTop !== top) {
            yield;
            if (!valid() || popup(element) !== scope) {
                return changed;
            }
            scope.scrollTop = top;
            if (!(await settle()) || !valid() || popup(element) !== scope) {
                return changed;
            }
        }
        for (const item of menuItems(element)) {
            const index = position(item);
            if (
                !Number.isInteger(index) ||
                index < 1 ||
                index > size ||
                (rows.has(index) && rows.get(index) !== signature(item))
            ) {
                return changed;
            }
            rows.set(index, signature(item));
            if (matches(text(item))) {
                if (target && target.index !== index) {
                    return "Multiple options match. Choose one on the site.";
                }
                target = { index, top };
            }
        }
        if (rows.size === size) {
            if (!target) {
                return;
            }
            if (scope.scrollTop !== target.top) {
                yield;
                if (!valid() || popup(element) !== scope) {
                    return changed;
                }
                scope.scrollTop = target.top;
                if (!(await settle()) || !valid() || popup(element) !== scope) {
                    return changed;
                }
            }
            const item = current();
            return item &&
                typeof item !== "string" &&
                position(item) === target.index &&
                signature(item) === rows.get(target.index)
                ? item
                : changed;
        }
        const next = Math.min(scope.scrollHeight - scope.clientHeight, top + scope.clientHeight);
        if (next <= top) {
            break;
        }
        top = next;
    }
    return partial;
}
