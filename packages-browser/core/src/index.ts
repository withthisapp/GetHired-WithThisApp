/**
 * @author GetHired Contributers
 * @package Browser Core
 * @namespace Root
 * @description Index
 */

export const sites = [
    { name: "LinkedIn", url: "https://www.linkedin.com/jobs/", label: "Job search" },
    { name: "Indeed", url: "https://www.indeed.com/", label: "Job search" },
    { name: "Workday", url: "https://workday.wd5.myworkdayjobs.com/Workday", label: "Workday careers" },
    { name: "Greenhouse", url: "https://job-boards.greenhouse.io/discord", label: "Discord" },
    { name: "Lever", url: "https://jobs.lever.co/zoox", label: "Zoox" },
    { name: "Ashby", url: "https://jobs.ashbyhq.com/notion", label: "Notion" },
] as const;

export type Site = typeof sites[number]["name"];
export type Command = "back" | "forward" | "reload" | "stop" | "close" | "home";
export interface PageState {
    site: Site | null;
    url: string;
    loading: boolean;
    status?: number;
    error?: string;
    back: boolean;
    forward: boolean;
    popup: boolean;
}

export type Shortcut = "toggle-sidebar" | "focus-address";

export interface BrowserAPI {
    modifier: string;
    onShortcut(listener: (action: Shortcut) => void): () => void;
    setViewport(left: number, top: number, width: number): void;
    versions: { electron: string; chromium: string };
    select(site: Site | null): void;
    navigate(url: string): void;
    command(action: Command): void;
    subscribe(listener: (state: PageState) => void): () => void;
}
