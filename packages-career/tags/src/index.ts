/**
 * @author GetHired Contributors
 * @package Career Tags
 * @namespace Root
 * @description Index
 */

export const tagTypes = ["technology", "skill", "competency"] as const;
export type TagType = (typeof tagTypes)[number];
export type TagKind = TagType | "unclassified";
export const tagLimit = 30;
export const nameLimit = 80;

// Only matched parentheses protect commas. An unfinished group must not
// absorb later tags or aliases when the editor saves a comma-separated list.
export function splitTags(input: string) {
    const cuts: number[] = [];
    const groups: { close: string; cuts: number }[] = [];
    for (let i = 0; i < input.length; i++) {
        const c = input.charAt(i);
        if (c === "(" || c === "（") {
            groups.push({ close: c === "(" ? ")" : "）", cuts: cuts.length });
        } else if (groups.at(-1)?.close === c) {
            cuts.length = groups.pop()!.cuts;
        } else if (/[,，、]/.test(c)) {
            cuts.push(i);
        } else if (/[;；\r\n]/.test(c)) {
            groups.length = 0;
            cuts.push(i);
        }
    }
    cuts.push(input.length);
    return cuts.map((end, i) => input.slice(i ? cuts[i - 1]! + 1 : 0, end));
}

export function displayName(name: string) {
    return name.normalize().trim().replace(/\s+/g, " ");
}

export function nameKey(name: string) {
    return displayName(name).toLowerCase();
}

export function names(input: string) {
    const unique = new Map<string, string>();
    for (const part of splitTags(input)) {
        const label = displayName(part);
        const key = nameKey(label);
        if (label && !unique.has(key)) {
            unique.set(key, label);
        }
    }
    return [...unique.values()];
}

export type TagName = { type: TagKind; name: string };
export function matchesTag(tag: TagName & { aliases: string[] }, query: TagName) {
    return tag.type === query.type && [tag.name, ...tag.aliases].some((word) => nameKey(word) === nameKey(query.name));
}
