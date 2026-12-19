/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Accounts
 */

import type { AccountCommand, AccountResult, BrowserAPI, PageContext, SiteAccount } from "@get-hired/browser-core";
import { SudoButton } from "@sudoui-react/button/styled";
import { KeyRound, X } from "lucide-react";
import { useEffect, useRef, useState, useCallback } from "react";
import "./assistant.css";

function useAccounts(browser: BrowserAPI) {
    const [sites, setSites] = useState<Record<string, string>>({});
    const [accounts, set] = useState<SiteAccount[]>([]);
    const [loaded, ready] = useState(false);
    const [busy, wait] = useState(false);
    const [result, show] = useState<AccountResult>({});
    const run = useCallback(
        async (command: AccountCommand): Promise<AccountResult> => {
            wait(true);
            try {
                const reply = await browser.accounts(command);
                if (reply.accounts) {
                    set(reply.accounts);
                    ready(true);
                }
                if (reply.sites) {
                    setSites(reply.sites);
                }
                show(reply);
                return reply;
            } catch {
                const error = { error: "Account unavailable. Please try again." };
                show(error);
                return error;
            } finally {
                wait(false);
            }
        },
        [browser],
    );
    useEffect(() => {
        void run({ action: "list" });
    }, [run]);
    const notice = result.error ? (
        <p
            role="alert"
            className="ga-error"
        >
            {result.error}
        </p>
    ) : (
        result.message && <p role="status">{result.message}</p>
    );
    return { accounts, run, busy, notice, sites, loaded };
}

function generate() {
    const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*+-"];
    const pool = sets.join("");
    const random = (n: number) => {
        let i;
        do {
            i = crypto.getRandomValues(new Uint8Array(1))[0]!;
        } while (i >= 256 - (256 % n));
        return i % n;
    };
    const chars = [...sets, ...Array<string>(16).fill(pool)].map((set) => set[random(set.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
        const j = random(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
}

function AccountEditor({
    scope,
    email,
    method,
    id,
    run,
    busy,
    done,
    registration,
}: {
    registration?: boolean;
    scope: string;
    email?: string | undefined;
    method: SiteAccount["method"];
    id?: string;
    run: ReturnType<typeof useAccounts>["run"];
    busy: boolean;
    done: () => void;
}) {
    const password = useRef<HTMLInputElement>(null);
    const [reveal, setReveal] = useState(false);
    return (
        <form
            className="gh-account-editor"
            autoComplete="off"
            onSubmit={(event) => {
                void (async () => {
                    event.preventDefault();
                    if (busy) {
                        return;
                    }
                    const form = event.currentTarget;
                    const reply = await run({
                        action: "save",
                        scope,
                        id,
                        email: form.emailAddress.value,
                        password: password.current?.value,
                    });
                    if (!reply.error) {
                        form.reset();
                        done();
                    }
                })().catch(reportError);
            }}
        >
            <label>
                Account email
                <input
                    name="emailAddress"
                    type="email"
                    required
                    maxLength={254}
                    defaultValue={email}
                />
            </label>
            {method === "password" && (
                <>
                    <label>
                        {id ? "Replacement password" : "Password"}
                        <input
                            type={reveal ? "text" : "password"}
                            ref={password}
                            autoComplete="new-password"
                            required
                            maxLength={512}
                        />
                    </label>
                    <div className="ga-row">
                        <button
                            type="button"
                            className="ga-link"
                            onClick={() => void setReveal(!reveal)}
                        >
                            {reveal ? "Hide" : "Show"}
                        </button>
                        {registration && (
                            <button
                                type="button"
                                className="ga-link"
                                onClick={() => {
                                    if (password.current) {
                                        password.current.value = generate();
                                    }
                                }}
                            >
                                Generate password
                            </button>
                        )}
                    </div>
                </>
            )}
            <p>Save locally only. This does not create or change an account on the website.</p>
            <div className="ga-row">
                <button
                    type="button"
                    className="ga-link"
                    disabled={busy}
                    onClick={done}
                >
                    Cancel
                </button>
                <SudoButton
                    size="small"
                    type="submit"
                    isDisabled={busy}
                >
                    Save account
                </SudoButton>
            </div>
        </form>
    );
}

export function Accounts({ browser }: { browser: BrowserAPI }) {
    const { accounts, busy, notice, run, sites } = useAccounts(browser);
    const [selected, set] = useState<{ id: string; action: "clear" | "remove" | "edit" }>();
    return (
        <section
            aria-labelledby="accounts-heading"
            className="gh-accounts"
        >
            <header>
                <KeyRound />
                <div>
                    <h2 id="accounts-heading">Accounts</h2>
                    <p>Save an account from the assistant on a sign-in or registration page.</p>
                </div>
                <span>{accounts.length} saved</span>
            </header>
            {notice}
            {accounts.map((a) => {
                const getAccountActions = () => {
                    if (selected?.id !== a.id) {
                        return (
                            <div className="gh-settings-actions">
                                <button
                                    type="button"
                                    className="ga-link"
                                    onClick={() => void set({ id: a.id, action: "edit" })}
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    className="ga-link"
                                    onClick={() => void set({ id: a.id, action: "clear" })}
                                >
                                    Clear site data
                                </button>
                                <button
                                    type="button"
                                    className="ga-link"
                                    onClick={() => void set({ id: a.id, action: "remove" })}
                                >
                                    Remove account
                                </button>
                            </div>
                        );
                    }
                    if (selected.action === "edit") {
                        return (
                            <AccountEditor
                                {...a}
                                run={run}
                                busy={busy}
                                done={() => void set(undefined)}
                            />
                        );
                    }
                    return (
                        <div>
                            <p>
                                {selected.action === "clear"
                                    ? "Clear cookies and local storage for this host? This affects all accounts on this host."
                                    : "Remove saved credentials from this device? This will not close the website account."}
                            </p>
                            <div className="gh-settings-actions">
                                <button
                                    type="button"
                                    className="ga-link"
                                    onClick={() => void set(undefined)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="ga-link"
                                    disabled={busy}
                                    onClick={() => {
                                        void (async () => {
                                            if (
                                                selected.action !== "edit" &&
                                                !(await run({ action: selected.action, id: a.id })).error
                                            ) {
                                                set(undefined);
                                            }
                                        })().catch(reportError);
                                    }}
                                >
                                    Confirm {selected.action === "clear" ? "clear" : "removal"}
                                </button>
                            </div>
                        </div>
                    );
                };
                return (
                    <details key={a.id}>
                        <summary>
                            {a.scope.slice(8)} · {a.email}
                        </summary>
                        {sites[a.scope] && <p>Last observed on this site · {sites[a.scope]}</p>}
                        <p>
                            {a.method === "password" ? "Password" : "Email only"} ·{" "}
                            {a.used ? "Last filled " + new Date(a.used).toLocaleString() : "Never filled"}
                        </p>
                        {a.method === "password" && (
                            <label>
                                <input
                                    type="checkbox"
                                    checked={a.automatic}
                                    disabled={busy}
                                    onChange={(event) =>
                                        void run({ action: "automatic", id: a.id, enabled: event.target.checked })
                                    }
                                />
                                Automatically sign in on this site
                            </label>
                        )}
                        {getAccountActions()}
                    </details>
                );
            })}
            <p>
                Passwords are encrypted on this device. Automatic sign-in can submit a recognized login once per site
                per app session. Verification stays with you.
            </p>
        </section>
    );
}

export function LoginPanel({
    browser,
    page,
    pageId,
    email,
    close,
    title,
    preparing,
}: {
    browser: BrowserAPI;
    page: PageContext;
    pageId: number;
    email?: string | undefined;
    close: () => void;
    title?: string | undefined;
    preparing: boolean;
}) {
    const { accounts, busy, notice, run, loaded } = useAccounts(browser);
    const [editing, edit] = useState(false);
    const matches = accounts.filter(
        (a) => a.scope === page.scope && (page.method === "email" || a.method === page.method),
    );
    const register = page.kind === "register";
    const getLoginHeading = () => {
        if (register) {
            return "Create account";
        }
        if (page.kind === "verify") {
            return "Verification";
        }
        return "Sign in";
    };
    const getSignInForm = () => {
        if (page.kind === "verify") {
            return <p>Complete verification on the site. Get Hired will resume when the application opens.</p>;
        }
        if (!page.method || !page.scope) {
            return <p>Continue on the website. The assistant will resume after sign-in.</p>;
        }
        if (editing) {
            return (
                <AccountEditor
                    registration={register}
                    scope={page.scope}
                    email={email}
                    method={page.method}
                    run={run}
                    busy={busy}
                    done={() => void edit(false)}
                />
            );
        }
        return (
            <>
                {loaded && !matches.length && register && email && page.method === "password" && (
                    <>
                        <p>{email}</p>
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={busy}
                            onClick={() => {
                                void (async () => {
                                    const saved = await run({
                                        action: "save",
                                        scope: page.scope,
                                        email,
                                        password: generate(),
                                    });
                                    const account = saved.accounts?.find(
                                        (a) =>
                                            a.scope === page.scope &&
                                            a.email === email.trim() &&
                                            !accounts.some((prior) => prior.id === a.id),
                                    );
                                    if (account) {
                                        await run({
                                            action: "fill",
                                            id: account.id,
                                            pageId,
                                            kind: "register",
                                            document: page.document,
                                        });
                                    }
                                })().catch(reportError);
                            }}
                        >
                            Generate password &amp; fill
                        </SudoButton>
                        <small>Saved on this device. Review terms and register on the site.</small>
                    </>
                )}
                {matches.map((a) => {
                    const getPasswordHint = () => {
                        if (page.method === "email") {
                            return "Fill only your email. Enter any code on the website.";
                        }
                        if (register) {
                            return "Review the registration and terms on the site before submitting.";
                        }
                        return "Fill your email and password on this site.";
                    };
                    return (
                        <div
                            key={a.id}
                            className="ga-card"
                        >
                            <strong>{a.email}</strong>
                            <p>{getPasswordHint()}</p>
                            <SudoButton
                                type="button"
                                size="small"
                                isDisabled={busy}
                                onClick={() =>
                                    void run({
                                        action: "fill",
                                        pageId,
                                        id: a.id,
                                        kind: page.kind,
                                        document: page.document,
                                    })
                                }
                            >
                                {register ? "Fill registration" : "Fill sign-in"}
                            </SudoButton>
                            {!register && a.method === "password" && page.method === "password" && (
                                <label className="gh-account-auto">
                                    <input
                                        type="checkbox"
                                        checked={a.automatic}
                                        disabled={busy}
                                        onChange={(e) =>
                                            void run({ action: "automatic", id: a.id, enabled: e.target.checked })
                                        }
                                    />
                                    Automatically sign in on this site
                                </label>
                            )}
                        </div>
                    );
                })}
                <button
                    type="button"
                    className="ga-link"
                    onClick={() => void edit(true)}
                >
                    {register ? "Enter credentials manually" : "Add account"}
                </button>
                {!register && matches.some((a) => a.method === "password") && (
                    <p>Enabling automatic sign-in can submit this login now. It runs once per site per app session.</p>
                )}
            </>
        );
    };
    return (
        <section
            className="ga"
            aria-label="Sign-in assistant"
        >
            <div className="ga-row ga-header">
                <h2>
                    <KeyRound size={17} />
                    {getLoginHeading()}
                </h2>
                <button
                    type="button"
                    aria-label="Close assistant"
                    onClick={close}
                >
                    <X size={18} />
                </button>
            </div>
            <div className="ga-scroll">
                <strong>{page.scope.slice(8)}</strong>
                {title && <p>{title}</p>}
                {preparing && <p role="status">Preparing your resume…</p>}
                {page.automatic && <p role="status">{page.automatic}</p>}
                {notice}
                {getSignInForm()}
            </div>
        </section>
    );
}
