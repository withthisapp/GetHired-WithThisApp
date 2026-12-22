/**
 * @author GetHired Contributors
 * @package Agent Settings
 * @namespace Root
 * @description Store
 */

import { randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { SettingsResult } from "./index.ts";

interface Encryption {
    isAsyncEncryptionAvailable(): Promise<boolean>;
    encryptStringAsync(value: string): Promise<Buffer>;
    decryptStringAsync(value: Buffer): Promise<{ result: string }>;
}

const apiKey = z
    .string()
    .trim()
    .min(1)
    .max(1024)
    .regex(/^[!-~]+$/);
const storedKey = z.strictObject({ apiKey });
const request = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("read") }),
    z.strictObject({ action: z.literal("retry") }),
    z.strictObject({ action: z.literal("session"), input: storedKey }),
    z.strictObject({ action: z.literal("endSession") }),
    z.strictObject({ action: z.literal("save"), input: storedKey }),
    z.strictObject({ action: z.literal("remove") }),
]);
export type SettingsRequest = z.input<typeof request>;

export function createSettingsStore(directory: string, encryption: Encryption) {
    const path = join(directory, "openai.enc");

    let locked = false;
    let sessionKey: string | undefined;

    function readSaved() {
        return readFile(path).catch((error) => {
            if (error.code === "ENOENT") {
                return undefined;
            }
            throw error;
        });
    }

    // Even checking availability can initialize a system key provider.
    // Only explicit setup should do so when there is nothing to decrypt.
    async function load(setup = false) {
        const bytes = await readSaved();
        if (!bytes && !setup) {
            return { state: "empty" } as const;
        }
        const available = await encryption.isAsyncEncryptionAvailable().catch(() => false);
        if (!available) {
            locked = !!bytes;
            return { state: bytes ? "locked" : "unavailable" } as const;
        }
        locked = false;
        if (!bytes) {
            return { state: "empty" } as const;
        }
        try {
            const { result } = await encryption.decryptStringAsync(bytes);
            const { apiKey: storedKeyValue } = storedKey.parse(JSON.parse(result));
            return { state: "configured", apiKey: storedKeyValue } as const;
        } catch {
            locked = true;
            return { state: "locked" } as const;
        }
    }

    async function handle(input: unknown): Promise<SettingsResult> {
        const parsed = request.safeParse(input);
        if (!parsed.success) {
            return { state: "error", reason: "invalidKey" };
        }
        const action = parsed.data;
        if (action.action === "session") {
            sessionKey = action.input.apiKey;
            return { state: "session" };
        }
        if (action.action === "endSession") {
            sessionKey = undefined;
        }
        // A temporary key is never persisted or returned through the bridge.
        // A stale removal request cannot affect a saved key underneath it.
        if (sessionKey) {
            return { state: "session" };
        }
        if (action.action === "read" || action.action === "endSession") {
            if (!(await readSaved())) {
                locked = false;
                return { state: "empty" };
            }
            return { state: locked ? "locked" : "configured" };
        }
        if (action.action === "remove") {
            await unlink(path).catch((error) => {
                if (error.code !== "ENOENT") {
                    throw error;
                }
            });
            locked = false;
            return { state: "empty" };
        }
        const stored = await load(true);
        if (action.action === "retry" || stored.state === "locked" || stored.state === "unavailable") {
            return { state: stored.state };
        }
        const bytes = await encryption.encryptStringAsync(JSON.stringify(action.input));
        // A failed replacement must leave the previous key usable.
        const temporary = path + "." + randomUUID();
        try {
            await writeFile(temporary, bytes, { mode: 0o600, flag: "wx" });
            await rename(temporary, path);
        } catch (error) {
            await unlink(temporary).catch(() => {});
            throw error;
        }
        return { state: "configured" };
    }

    // Keep reads, replacements and removal in order across screen changes.
    let pending = Promise.resolve();
    let active: Promise<string | undefined> | undefined;
    function dispatch(input: unknown) {
        active = undefined;
        const result = pending
            .then(() => handle(input))
            .catch((): SettingsResult => ({ state: "error", reason: "storage" }));
        pending = result.then(() => {});
        return result;
    }
    // This capability remains in the desktop main process, outside the settings bridge.
    return Object.assign(dispatch, {
        getKey() {
            // Concurrent tasks share one read. A declined unlock stays local
            // until Retry, replacing the key or removing it in Settings.
            if (!active) {
                const read = pending.then(async () => {
                    if (sessionKey || locked) {
                        return sessionKey;
                    }
                    const stored = await load();
                    return stored.state === "configured" ? stored.apiKey : undefined;
                });
                active = read;
                function finish() {
                    if (active === read) {
                        active = undefined;
                    }
                }
                pending = read.then(finish, finish);
            }
            return active;
        },
    });
}
