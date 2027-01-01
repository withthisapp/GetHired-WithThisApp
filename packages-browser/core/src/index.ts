/**
 * @author GetHired Contributors
 * @package Browser Core
 * @namespace Root
 * @description Index
 */

export const localScreens = [
    "Environment",
    "Career profile",
    "Resumes",
    "Settings",
    "Background tasks",
    "Applications",
] as const;
export type LocalScreen = (typeof localScreens)[number];

export function isLocalScreen(value: unknown): value is LocalScreen {
    return localScreens.some((screen) => screen === value);
}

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
export type TabAction =
    | { action: "new"; url: string }
    | { action: "select" | "close"; id: number }
    | { action: "move"; id: number; target: number };
export interface TabInfo {
    journey: number;
    openerJourney?: number | undefined;
    id: number;
    title: string;
    host: string;
    icon?: string | undefined;
}
export interface WorkspaceState {
    screen: WorkspaceScreen;
    collapsed: boolean;
    tabs: TabInfo[];
    page?: PageState | undefined;
}

export interface PageState {
    activeId: number;
    journey: number;
    pageId: number;
    url: string;
    loading: boolean;
    status?: number | undefined;
    error?: string | undefined;
    back: boolean;
    forward: boolean;
    popup: boolean;
}

export type PageKind = "ordinary" | "application" | "step" | "sign-in" | "register" | "verify" | "submitted";
export interface PageContext {
    version: number;
    kind: PageKind;
    document: string;
    scope: string;
    method?: "email" | "password";
    automatic?: string;
}

export interface SiteAccount {
    id: string;
    scope: string;
    email: string;
    method: "email" | "password";
    automatic: boolean;
    used: number;
}
export type AccountCommand =
    | { action: "list" }
    | { action: "save"; scope: string; email: string; password?: string | undefined; id?: string | undefined }
    | { action: "remove" | "clear"; id: string }
    | { action: "automatic"; id: string; enabled: boolean }
    | { action: "fill"; id: string; document: string; pageId: number; kind: PageKind };
export interface AccountResult {
    accounts?: SiteAccount[];
    sites?: Record<string, string>;
    message?: string;
    error?: string | undefined;
}

export type TaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled" | "interrupted";
export interface TaskInfo {
    id: string;
    label: string;
    status: TaskStatus;
    jobId?: string | undefined;
    revision?: number | undefined;
    requests: number;
    message?: string | undefined;
}
export interface TaskState {
    limit: number;
    paused: boolean;
    blockedUntil: number;
    items: TaskInfo[];
    tabs: Record<number, TaskStatus>;
}
export type TaskCommand =
    | { action: "cancel" | "retry"; id: string }
    | { action: "pause" | "resume" }
    | { action: "limit"; limit: number };

export type Shortcut = "focus-address";

export type UpdateChannel = "stable" | "beta";
export type UpdateCommand =
    | { action: "check" | "download" | "install" }
    | { action: "automatic"; enabled: boolean }
    | { action: "channel"; channel: UpdateChannel };
export interface UpdateState {
    version: string;
    build: number;
    channel: UpdateChannel;
    automatic: boolean;
    phase:
        | "disabled"
        | "idle"
        | "checking"
        | "current"
        | "available"
        | "downloading"
        | "ready"
        | "installing"
        | "error";
    checked?: number;
    target?: string | undefined;
    notes?: string | undefined;
    progress?: number | undefined;
    error?: string | undefined;
}

// Presentation keys are scoped to one document. The local indicator never
// receives field IDs, stored answers, profile values or permission to write.
export interface ApplicationQuestion {
    key: string;
    label: string;
    hint?: string | undefined;
    editor?:
        | {
              type: "text" | "email" | "tel" | "url" | "date" | "month" | "textarea" | "select";
              limit: number;
              options?: string[] | undefined;
              remember?: "profile" | "shared" | "company" | "job" | "source" | undefined;
          }
        | undefined;
}
export type ApplicationAction =
    | "indicator-ready"
    | "indicator-unavailable"
    | "expand"
    | "collapse"
    | "pause"
    | "retry"
    | "details"
    | { action: "locate"; key: string }
    | { action: "fill"; answers: { key: string; value: string; remember: boolean }[] };
export interface ApplicationIndicator {
    title: string;
    detail: string;
    expanded: boolean;
    questions: ApplicationQuestion[];
    pending: boolean;
    submitting: boolean;
    message: string;
    action: "pause" | "retry" | undefined;
}

export interface BrowserAPI {
    present(pageId: number, view: ApplicationIndicator | "details" | null): void;
    onApplicationAction(listener: (pageId: number, action: ApplicationAction) => void): () => void;
    updates(listener: (state: UpdateState) => void): () => void;
    update(command: UpdateCommand): void;
    modifier: string;
    observe(listener: (id: number, url: string, page: PageContext) => void): () => void;
    context(pageId: number): Promise<PageContext | null>;
    accounts(command: AccountCommand): Promise<AccountResult>;
    onShortcut(listener: (action: Shortcut) => void): () => void;
    setViewport(left: number, top: number, width: number): void;
    show(screen: LocalScreen): void;
    toggleSidebar(): void;
    readShortcuts(): Promise<SiteShortcut[] | null>;
    saveShortcuts(sites: SiteShortcut[]): Promise<boolean>;
    tab(action: TabAction): void;
    navigate(url: string): void;
    command(action: Command): void;
    tasks(listener: (state: TaskState) => void): () => void;
    task(command: TaskCommand): void;
    subscribe(listener: (state: WorkspaceState) => void): () => void;
}
