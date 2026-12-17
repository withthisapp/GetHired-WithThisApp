/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Root
 * @description Url
 */

export function addressURL(input: string) {
    const value = input.trim();
    if (/[\r\n\t]/.test(value)) return;
    if (/^https:\/\//i.test(value)) return secureURL(value);
    if (!/^[^/:?#\s]+\.[^/:?#\s]+(?::\d+)?(?:[/?#]|$)/.test(value)) return;
    return secureURL("https://" + value);
}

export function secureURL(input: string): string | undefined {
    try {
        const url = new URL(input);
        if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {
        return undefined;
    }
}

export function signInURL(url: URL) {
    return ["accounts.google.com", "login.microsoftonline.com", "appleid.apple.com"].includes(url.hostname)
        || /(?:^|\/)(?:oauth2?|authorize|sso|sign-?in|login|register|sign-?up|verify|verification|reset-password|forgot-password|create-account)(?:\/|$)/i.test(url.pathname);
}

export function restorableURL(input: unknown) {
    if (typeof input !== "string") return;
    const href = secureURL(input);
    if (!href) return;
    const url = new URL(href);
    if (signInURL(url)) return;
    for (const params of [url.searchParams, new URLSearchParams(url.hash.slice(1))]) {
        for (const key of params.keys()) {
            if (/(?:token|password|secret|signature|api[_-]?key|session[_-]?id)$|(?:^|[?&_-])(?:code|session|auth|sig)$/i.test(key)) return;
        }
    }
    return url.href;
}
