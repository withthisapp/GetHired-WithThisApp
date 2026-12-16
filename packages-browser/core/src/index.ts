/**
 * @author GetHired Contributers
 * @package Browser Core
 * @namespace Root
 * @description Index
 */

export type LocalScreen = "Environment" | "Career profile" | "Settings";
export type WorkspaceScreen = "Browser" | LocalScreen;
export interface SiteShortcut {
    name: string;
    url: string;
}

export const defaultShortcuts: SiteShortcut[] = [
    { name: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/search" },
    { name: "Indeed", url: "https://www.indeed.com/" },
    { name: "Glassdoor", url: "https://www.glassdoor.com/" },
];

export type Command = "back" | "forward" | "reload" | "stop" | "close";
export type TabAction = { action: "new"; url: string } | { action: "select" | "close"; id: number }
    | { action: "move"; id: number; target: number };
export interface TabInfo {
    id: number;
    title: string;
    host: string;
    icon?: string;
}
export interface WorkspaceState {
    screen: WorkspaceScreen;
    collapsed: boolean;
    tabs: TabInfo[];
    page?: PageState;
}

export interface PageState {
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

export type Shortcut = "focus-address";

export interface BrowserAPI {
    modifier: string;
    onShortcut(listener: (action: Shortcut) => void): () => void;
    setViewport(left: number, top: number, width: number): void;
    show(screen: LocalScreen): void;
    toggleSidebar(): void;
    readShortcuts(): Promise<SiteShortcut[] | null>;
    saveShortcuts(sites: SiteShortcut[]): Promise<boolean>;
    tab(action: TabAction): void;
    navigate(url: string): void;
    command(action: Command): void;
    subscribe(listener: (state: WorkspaceState) => void): () => void;
}
