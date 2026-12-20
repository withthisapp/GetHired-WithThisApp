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
// Older encrypted files can contain a user-selected model. Never use it for routing.
const storedKey = z.strictObject({ apiKey, model: z.string().optional() });
const request = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("read") }),
    z.strictObject({ action: z.literal("save"), input: z.strictObject({ apiKey }) }),
    z.strictObject({ action: z.literal("remove") }),
]);
export type SettingsRequest = z.input<typeof request>;

export function createSettingsStore(directory: string, encryption: Encryption) {
    const path = join(directory, "openai.enc");

    async function load() {
        const bytes = await readFile(path).catch((error) => {
            if (error.code === "ENOENT") {
                return undefined;
            }
            throw error;
        });
        const available = await encryption.isAsyncEncryptionAvailable().catch(() => false);
        if (!available) {
            return { state: bytes ? "locked" : "unavailable" } as const;
        }
        if (!bytes) {
            return { state: "empty" } as const;
        }
        try {
            const { result } = await encryption.decryptStringAsync(bytes);
            const { apiKey: storedKeyValue } = storedKey.parse(JSON.parse(result));
            return { state: "configured", apiKey: storedKeyValue } as const;
        } catch {
            return { state: "locked" } as const;
        }
    }

    async function handle(input: unknown): Promise<SettingsResult> {
        const parsed = request.safeParse(input);
        if (!parsed.success) {
            return { state: "error", reason: "invalidKey" };
        }
        const action = parsed.data;
        if (action.action === "remove") {
            await unlink(path).catch((error) => {
                if (error.code !== "ENOENT") {
                    throw error;
                }
            });
            return { state: "empty" };
        }
        const stored = await load();
        if (action.action === "read" || stored.state === "locked" || stored.state === "unavailable") {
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
    function dispatch(input: unknown) {
        const result = pending
            .then(() => handle(input))
            .catch((): SettingsResult => ({ state: "error", reason: "storage" }));
        pending = result.then(() => {});
        return result;
    }
    // This capability remains in the desktop main process, outside the settings bridge.
    return Object.assign(dispatch, {
        async getKey() {
            await pending;
            const stored = await load();
            return stored.state === "configured" ? stored.apiKey : undefined;
        },
    });
}
