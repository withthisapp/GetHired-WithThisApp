/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Root
 * @description Pages
 */

import type { TabInfo } from "@get-hired/browser-core";
import { isolatedPreferences } from "@get-hired/browser-permissions";
import { Menu, WebContentsView, type HandlerDetails, type Session } from "electron";
import { restorableURL, secureURL, signInURL } from "./url.ts";
export interface Page {
    view: WebContentsView;
    requested: string;
    status?: number | undefined;
    error?: string | undefined;
}

export interface Tab extends TabInfo {
    pages: Page[];
    restore?: string | undefined;
}

function isSignInPopup({ url, frameName, features }: HandlerDetails) {
    return (
        signInURL(new URL(url)) ||
        (/(?:popup|width|height)\b/i.test(features) && /auth|login|signin|sso/i.test(frameName))
    );
}

interface PageHost {
    publish(): void;
    display(): void;
    remember(): void;
    remove(tab: Tab): void;
    open(url: string, background: boolean, opener: Tab): void;
    add(url: string, background: boolean, opener: Tab): Tab;
    isVisible(page: Page): boolean;
    hasTab(tab: Tab): boolean;
}
export function createPageHandler(
    profile: Session,
    { publish, display, remember, remove, open, add, isVisible, hasTab }: PageHost,
) {
    function attach(view: WebContentsView, url: string, tab: Tab, popup = false): Page {
        const contents = view.webContents;
        const page: Page = { view, requested: url };
        tab.pages.push(page);
        const refresh = () => {
            if (isVisible(page)) {
                publish();
            }
        };
        const rememberURL = (destination: string) => {
            const next = restorableURL(destination);
            if (next === tab.restore) {
                return;
            }
            tab.restore = next;
            remember();
        };
        const block = () => {
            page.error = "Only HTTPS links are supported";
            refresh();
        };
        contents.on("will-navigate", (event) => {
            if (!secureURL(event.url)) {
                event.preventDefault();
                block();
            }
        });
        contents.on("will-redirect", (event) => {
            if (event.isMainFrame && !secureURL(event.url)) {
                event.preventDefault();
                block();
            }
        });
        contents.on("context-menu", (_event, params) => {
            const link = secureURL(params.linkURL);
            if (!link || !isVisible(page)) {
                return;
            }
            Menu.buildFromTemplate([
                {
                    label: "Open Link in New Tab",
                    click: () => {
                        if (isVisible(page)) {
                            open(link, true, tab);
                        }
                    },
                },
            ]).popup();
        });
        contents.setWindowOpenHandler((details) => {
            const { url: destination, disposition } = details;
            if (
                !isVisible(page) ||
                tab.pages.length >= 6 ||
                (!secureURL(destination) && destination !== "about:blank")
            ) {
                page.error = "Popup blocked";
                refresh();
                return { action: "deny" };
            }
            const background = disposition === "background-tab";
            const isPopup = !background && isSignInPopup(details);
            return {
                action: "allow",
                outlivesOpener: !isPopup,
                createWindow(options) {
                    // Chromium owns the original navigation, including POST bodies and window.opener.
                    const child = new WebContentsView({
                        ...options,
                        webPreferences: { ...options.webPreferences, ...isolatedPreferences, session: profile },
                    });
                    attach(child, destination, isPopup ? tab : add(destination, background, tab), isPopup);
                    display();
                    return child.webContents;
                },
            };
        });
        if (!popup) {
            contents.on("page-title-updated", (_event, title) => {
                tab.title = title.trim().slice(0, 240);
                publish();
            });
            contents.on("page-favicon-updated", (_event, icons) => {
                tab.icon = icons.map(secureURL).find(Boolean);
                publish();
            });
        }
        contents.on("did-start-navigation", ({ url: destination, isSameDocument, isMainFrame }) => {
            if (isMainFrame && !isSameDocument) {
                page.requested = destination;
                page.error = undefined;
                page.status = undefined;
                refresh();
            }
        });
        contents.on("did-navigate", (_event, destination, status) => {
            page.status = status;
            if (!popup) {
                rememberURL(destination);
                tab.title = "";
                tab.host = new URL(destination).hostname;
                tab.icon = undefined;
                publish();
            } else {
                refresh();
            }
        });
        contents.on("did-fail-load", (_event, code, message, _url, main) => {
            if (main && code !== -3) {
                page.error = message || String(code);
                refresh();
            }
        });
        contents.on("render-process-gone", () => {
            page.error = "Page stopped. Reload to retry.";
            refresh();
        });
        contents.on("did-navigate-in-page", (_event, destination, main) => {
            if (main && !popup) {
                rememberURL(destination);
            }
            refresh();
        });
        contents.on("did-start-loading", refresh);
        contents.on("did-stop-loading", refresh);
        contents.on("destroyed", () => {
            if (!hasTab(tab)) {
                return;
            }
            tab.pages.splice(tab.pages.indexOf(page), 1);
            if (!popup) {
                remove(tab);
            } else {
                display();
            }
        });
        return page;
    }

    return attach;
}
