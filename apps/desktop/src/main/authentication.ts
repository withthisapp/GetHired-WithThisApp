/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Authentication
 */

import type { AccountCommand, AccountResult, PageContext, PageKind } from "@get-hired/browser-core";
import type { Session, WebContents } from "electron";
import { accountScope, type openAccounts } from "./accounts.ts";
import { classifyPage } from "./context.ts";

interface Fill {
    document: string;
    kind: PageKind;
    email: string;
    password: string;
    automatic: boolean;
}

// Never read a password back from a page. Secrets go directly from the main
// process to the matching HTTPS document, outside the agent's inspection API.
function visit(classify: typeof classifyPage, scope: typeof accountScope, expected: string, fill: Fill) {
    if (location.href !== expected || location.protocol !== "https:") {
        return null;
    }
    const page = classify();
    const { kind, key } = page;
    if (
        document.hidden ||
        key !== fill.document ||
        kind !== fill.kind ||
        !("user" in page) ||
        !page.method ||
        !page.user ||
        (page.method === "password" && !fill.password)
    ) {
        return false;
    }
    const { user, secret, enter } = page;
    const controls = [user, ...secret];
    const form = user.form;
    // Workday handles submission in JS. Only allow its default-method form
    // when no credential can be serialized into a query string.
    const workday = () =>
        location.hostname.endsWith(".myworkdayjobs.com") &&
        form &&
        !form.hasAttribute("action") &&
        !form.hasAttribute("method") &&
        controls.every((e) => !e.name) &&
        user.dataset.automationId === "email" &&
        (!fill.automatic || enter?.dataset.automationId === "signInSubmitButton");
    const valid = () =>
        location.href === expected &&
        controls.every(
            (e) =>
                e.isConnected &&
                e.form === form &&
                !e.matches(":disabled,[readonly],[aria-disabled=true]") &&
                e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
                e.clientWidth >= 8 &&
                e.clientHeight >= 8,
        ) &&
        (!form ||
            ((form.method === "post" || workday()) &&
                scope(form.action) === scope(expected) &&
                !form.querySelector("[formaction],[formmethod],[formtarget]") &&
                (!form.target || form.target === "_self")));
    if (!valid() || (user.value && user.value !== fill.email) || secret.some((e) => e.value.length)) {
        return false;
    }
    const safeSubmit = () =>
        kind === "sign-in" &&
        secret.length === 1 &&
        form &&
        enter instanceof HTMLButtonElement &&
        enter.type === "submit" &&
        enter.form === form &&
        !enter.disabled &&
        /^(sign ?in|log ?in|登录)$/i.test(enter.innerText.trim()) &&
        form.querySelectorAll("input[type=password]").length === 1 &&
        !form.querySelector(
            "input[type=file],textarea,select,[autocomplete=one-time-code],input[type=checkbox]:required",
        ) &&
        !document.querySelector('iframe[src*="captcha"],[data-sitekey],[role=alert]:not(:empty)');
    if (fill.automatic && !safeSubmit()) {
        return false;
    }
    if (controls.some((e) => e.maxLength >= 0 && e.maxLength < (e === user ? fill.email : fill.password).length)) {
        return false;
    }
    for (const input of controls) {
        if (!valid() || (input.value && input !== user) || (input.type !== "password" && input !== user)) {
            return false;
        }
        const value = input === user ? fill.email : fill.password;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (fill.automatic) {
        if (
            !valid() ||
            !safeSubmit() ||
            !form?.checkValidity() ||
            user.value !== fill.email ||
            secret[0]?.value !== fill.password
        ) {
            return false;
        }
        form.requestSubmit(enter);
    }
    return true;
}

async function inspect(page: WebContents, url: string, fill: Fill) {
    const code =
        "(" +
        visit.toString() +
        ")(" +
        classifyPage.toString() +
        "," +
        accountScope.toString() +
        "," +
        JSON.stringify(url) +
        "," +
        JSON.stringify(fill) +
        ")";
    return page.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
}

export function authentication(
    active: () => WebContents | undefined,
    focused: () => boolean,
    profile: Session,
    store: () => ReturnType<typeof openAccounts>,
) {
    const attempts = new Set<string>();
    // A site can show that a session exists without identifying the account.
    const sites = new Map<string, string>();
    const notices = new Map<string, string>();
    function target(id: number) {
        const page = active();
        if (!page || page.isDestroyed() || page.id !== id || page.isLoadingMainFrame()) {
            throw new Error("Page changed");
        }
        return page;
    }
    async function fill(id: string, pageId: number, document: string, kind: PageKind, automatic: boolean) {
        const page = target(pageId);
        const url = page.getURL();
        const account = store().get(id);
        if (account.scope !== accountScope(url) || (automatic && !account.automatic)) {
            return false;
        }
        const password = await store().unlock(account);
        if (page !== target(pageId) || url !== page.getURL() || !focused()) {
            return false;
        }
        const ok = await inspect(page, url, { email: account.email, password, document, kind, automatic });
        if (ok === true) {
            store().used(id);
        }
        return ok === true;
    }
    async function onPage(pageId: number, url: string, info: PageContext & { signedIn: boolean }) {
        const page = target(pageId);
        if (page.getURL() !== url) {
            return null;
        }
        const { scope } = info;
        if (scope) {
            if (info.kind === "sign-in") {
                sites.set(scope, "Sign-in page");
            } else if (info.kind === "verify") {
                sites.set(scope, "Verification");
            } else if (info.signedIn) {
                sites.set(scope, "Signed in");
            } else {
                sites.delete(scope);
            }
        }
        if (info.kind === "sign-in" && info.method === "password" && scope && focused()) {
            const account =
                !attempts.has(scope) &&
                store()
                    .list(scope)
                    .find((a) => a.automatic);
            if (account) {
                // A redirect back to login must not start a password retry loop.
                attempts.add(scope);
                const ok = await fill(account.id, pageId, info.document, info.kind, true).catch(() => false);
                notices.set(
                    info.document,
                    ok
                        ? "Sign-in requested. Check the site before retrying."
                        : "Automatic sign-in paused. Check the site and sign in manually.",
                );
            }
        }
        return {
            version: info.version,
            kind: info.kind,
            document: info.document,
            method: info.method,
            scope,
            automatic: info.kind === "sign-in" ? notices.get(info.document) : undefined,
        };
    }
    async function run(command: AccountCommand): Promise<AccountResult> {
        const db = store();
        switch (command.action) {
            case "list":
                return { accounts: db.list(), sites: Object.fromEntries(sites) };
            case "save": {
                const current = command.id ? undefined : accountScope(active()?.getURL() ?? "");
                return db.save(command, current);
            }
            case "automatic":
                return db.save(command);
            case "fill": {
                const ok = await fill(command.id, command.pageId, command.document, command.kind, false);
                return ok
                    ? { message: "Filled. Review the site and continue there." }
                    : {
                          error: "Use an empty form on the same site. If this layout is unsupported, continue manually.",
                      };
            }
            case "remove":
                db.remove(command.id);
                return { accounts: db.list(), message: "Removed from this device. Website sessions are unchanged." };
            case "clear": {
                const { scope } = db.get(command.id);
                const { hostname, origin } = new URL(scope);
                // Electron clearData with cookies would clear sibling employers too.
                const cookies = await profile.cookies.get({ domain: hostname });
                for (const cookie of cookies) {
                    if (cookie.domain?.replace(/^\./, "") !== hostname) {
                        continue;
                    }
                    await profile.cookies.remove(origin + (cookie.path || "/"), cookie.name);
                }
                await profile.clearData({
                    origins: [origin],
                    originMatchingMode: "origin-in-all-contexts",
                    dataTypes: ["localStorage", "indexedDB", "serviceWorkers"],
                });
                for (const site of sites.keys()) {
                    if (new URL(site).origin === origin) {
                        sites.delete(site);
                    }
                }
                for (const account of db.list()) {
                    if (new URL(account.scope).origin === origin) {
                        attempts.add(account.scope);
                    }
                }
                return {
                    sites: Object.fromEntries(sites),
                    accounts: db.list(),
                    message: "Site data cleared. Reload open tabs. Shared sign-in providers may stay signed in.",
                };
            }
            default:
                throw new Error("Invalid command");
        }
    }
    let pending = Promise.resolve();
    function execute<T>(work: () => Promise<T>, fallback: T) {
        const result = pending.then(work).catch(() => fallback);
        pending = result.then(() => {});
        return result;
    }
    return {
        onPage: (...args: Parameters<typeof onPage>) => execute(() => onPage(...args), null),
        accounts: (command: AccountCommand) =>
            execute(() => run(command), {
                error: "Could not access this account. Check secure storage, the current page and any duplicate email.",
            }),
    };
}
