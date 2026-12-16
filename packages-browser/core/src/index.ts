/**
 * @author GetHired Contributers
 * @package Browser Core
 * @namespace Root
 * @description Index
 */

export const homeURL = "https://www.linkedin.com/jobs/search";

export type Command = "back" | "forward" | "reload" | "stop" | "close" | "home";
export type TabAction = { action: "new" } | { action: "select" | "close"; id: number }
    | { action: "move"; id: number; target: number };
export interface TabInfo {
    id: number;
    title: string;
    host: string;
    icon?: string;
}
export interface PageState {
    tabs: TabInfo[];
    activeId: number;
    pageId: number;
    url: string;
    loading: boolean;
    status?: number;
    error?: string;
    back: boolean;
    forward: boolean;
    popup: boolean;
}

export type Shortcut = "toggle-sidebar" | "focus-address" | "show-browser";

export interface BrowserAPI {
    modifier: string;
    onShortcut(listener: (action: Shortcut) => void): () => void;
    setViewport(left: number, top: number, width: number): void;
    setBrowsing(visible: boolean): void;
    tab(action: TabAction): void;
    navigate(url: string): void;
    command(action: Command): void;
    subscribe(listener: (state: PageState) => void): () => void;
}
