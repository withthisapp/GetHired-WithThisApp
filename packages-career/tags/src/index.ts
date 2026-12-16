/**
 * @author GetHired Contributers
 * @package Career Tags
 * @namespace Root
 * @description Index
 */

export const tagTypes = ["technology", "skill", "competency"] as const;
export type TagType = typeof tagTypes[number];
export type TagKind = TagType | "unclassified";
export const separator = /[,，;；、\r\n]/;
export const tagLimit = 30;
export const nameLimit = 80;

export function displayName(name: string) {
    return name.normalize().trim().replace(/\s+/g, " ");
}

export function nameKey(name: string) {
    return displayName(name).toLowerCase();
}

export function names(input: string) {
    const unique = new Map<string, string>();
    for (const part of input.split(separator)) {
        const label = displayName(part);
        const key = nameKey(label);
        if (label && !unique.has(key)) unique.set(key, label);
    }
    return [...unique.values()];
}

export type TagName = { type: TagKind; name: string };
export function matchesTag(tag: TagName & { aliases: string[] }, query: TagName) {
    return tag.type === query.type && [tag.name, ...tag.aliases].some(word => nameKey(word) === nameKey(query.name));
}
