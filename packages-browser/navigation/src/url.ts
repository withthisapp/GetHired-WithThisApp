/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Root
 * @description Url
 */

export function secureURL(input: string): string | undefined {
    try {
        const url = new URL(input);
        if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {
        return undefined;
    }
}
