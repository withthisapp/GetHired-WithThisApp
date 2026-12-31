/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Accounts
 */

import type { AccountCommand, AccountResult, SiteAccount } from "@get-hired/browser-core";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

interface Encryption {
    isAsyncEncryptionAvailable(): Promise<boolean>;
    encryptStringAsync(value: string): Promise<Buffer>;
    decryptStringAsync(value: Buffer): Promise<{ result: string }>;
}

// Match exact HTTPS origins, including ports. Shared recruiting hosts may
// additionally partition their candidate accounts by a path component.
export function accountScope(input: string) {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password) {
        throw new Error("Invalid site");
    }
    const shared =
        /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com|lever\.co|greenhouse\.io|ashbyhq\.com|smartrecruiters\.com)$/.test(
            url.hostname,
        );
    if (!shared) {
        return url.origin;
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (/^[a-z]{2}[-_][A-Z]{2}$/.test(parts[0] ?? "")) {
        parts.shift();
    }
    const tenant = parts[0] === "recruiting" ? parts.slice(0, 3) : parts.slice(0, 1);
    if (
        !tenant.length ||
        tenant.some((p) => !/^[\w.-]{1,120}$/.test(p)) ||
        /^(login|signin|auth|apply|register|job|jobs|recruiting)$/i.test(tenant.join("/"))
    ) {
        return "";
    }
    return url.origin + "/" + tenant.join("/");
}

type Row = SiteAccount & { sealed: Uint8Array };

function isMethod(value: unknown): value is SiteAccount["method"] {
    return value === "email" || value === "password";
}
const invalid = { error: "Check the account and the current site, then try again." };

export function openAccounts(file: string, encryption: Encryption) {
    const db = new DatabaseSync(file);
    db.exec(
        "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS accounts (" +
            "id TEXT PRIMARY KEY, scope TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE, method TEXT NOT NULL, " +
            "automatic INTEGER NOT NULL, used INTEGER NOT NULL, sealed BLOB NOT NULL, UNIQUE(scope,email)) STRICT",
    );
    function list(scope?: string): SiteAccount[] {
        const records = db
            .prepare("SELECT id,scope,email,method,automatic,used FROM accounts ORDER BY scope,email")
            .all();
        return records
            .filter((r) => !scope || r.scope === scope)
            .flatMap((row) =>
                isMethod(row.method)
                    ? [
                          {
                              id: String(row.id),
                              scope: String(row.scope),
                              email: String(row.email),
                              method: row.method,
                              automatic: !!row.automatic,
                              used: Number(row.used),
                          },
                      ]
                    : [],
            );
    }
    function get(id: string) {
        const row = db.prepare("SELECT * FROM accounts WHERE id=?").get(id) as unknown as Row | undefined;
        if (!row || !isMethod(row.method) || !row.scope || accountScope(row.scope) !== row.scope) {
            throw new Error("Unknown account");
        }
        return { ...row, automatic: !!row.automatic };
    }
    async function unlock(row: Row) {
        if (!(await encryption.isAsyncEncryptionAvailable())) {
            throw new Error("Locked");
        }
        const { result } = await encryption.decryptStringAsync(Buffer.from(row.sealed));
        const data = JSON.parse(result);
        if (
            data.id !== row.id ||
            data.scope !== row.scope ||
            data.email !== row.email ||
            data.automatic !== row.automatic ||
            typeof data.password !== "string" ||
            !!data.password !== (row.method === "password")
        ) {
            throw new Error("Invalid credential");
        }
        return data.password as string;
    }
    async function save(
        command: Extract<AccountCommand, { action: "save" | "automatic" }>,
        current?: string,
    ): Promise<AccountResult> {
        const prior = command.id ? get(command.id) : undefined;
        const toggle = command.action === "automatic";
        if (toggle && (!prior || prior.method !== "password" || typeof command.enabled !== "boolean")) {
            return invalid;
        }
        const scope = toggle ? prior!.scope : command.scope;
        if (!scope || scope !== (prior?.scope ?? current) || accountScope(scope) !== scope) {
            return invalid;
        }
        const email = toggle ? prior!.email : command.email.trim();
        const password = toggle ? await unlock(prior!) : (command.password ?? "");
        if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email.length > 254 ||
            typeof password !== "string" ||
            password.length > 512 ||
            /[\0\r\n]/.test(password)
        ) {
            return invalid;
        }
        const automatic = toggle && command.enabled;
        if (automatic && list(scope).some((r) => r.automatic && r.id !== prior?.id)) {
            return { error: "Turn off automatic sign-in for the other account on this site first." };
        }
        if (!(await encryption.isAsyncEncryptionAvailable())) {
            return { error: "Unlock secure storage on this device to save accounts." };
        }
        const id = prior?.id ?? randomUUID();
        const sealed = await encryption.encryptStringAsync(JSON.stringify({ id, scope, email, password, automatic }));
        db.prepare(
            "INSERT INTO accounts VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET " +
                "email=excluded.email,method=excluded.method,automatic=excluded.automatic,sealed=excluded.sealed",
        ).run(id, scope, email, password ? "password" : "email", +automatic, prior?.used ?? 0, sealed);
        return { accounts: list(), message: "Account saved on this device." };
    }
    return {
        list,
        get,
        save,
        unlock,
        used(id: string) {
            db.prepare("UPDATE accounts SET used=? WHERE id=?").run(Date.now(), id);
        },
        remove(id: string) {
            db.prepare("DELETE FROM accounts WHERE id=?").run(id);
        },
        close() {
            db.close();
        },
    };
}
