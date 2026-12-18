/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Discovery
 */

import {
    documentFile,
    excludedFolder,
    extractedDocumentSchema,
    folderLimit,
    type DiscoveryEvent,
    type ResumeDocument,
    type SourceDraft,
} from "@get-hired/career-profile/import";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, relative } from "node:path";

const megabyte = 1024 * 1024;
export const fingerprint = (doc: ResumeDocument) =>
    createHash("sha256").update(JSON.stringify(doc.pages)).digest("hex");

type Entry = { path: string; directory: boolean };

// Only the native picker supplies a root. Tool calls reference entries already
// returned by this session. No model or renderer string is used to open a path.
export function createDiscovery(
    root: string,
    slots: number,
    previous: SourceDraft[],
    signal: AbortSignal,
    send: (event: DiscoveryEvent) => void,
    includeBuild = false,
) {
    const entries: Entry[] = [{ path: "", directory: true }];
    const ids = new Map<string, number>();
    const requested = new Set<number>();
    const seen = new Set(previous.map((d) => d.fingerprint));
    let bytesLeft = 40 * megabyte;
    let limit = Math.min(slots, folderLimit);
    let waiting: ((raw: unknown) => boolean) | undefined;
    const progress = (message: string) => void send({ kind: "activity", message });

    async function resolve(path: string) {
        signal.throwIfAborted();
        const absolute = join(root, path);
        const actual = await realpath(absolute);
        if (actual !== absolute || relative(root, actual).split(/[\\/]/).includes("..")) {
            throw new Error("Outside folder");
        }
        return absolute;
    }

    async function list(directory: number, offset: number, query?: string) {
        const start = entries[directory];
        if (!start?.directory || offset > 4000) {
            throw new Error("Unknown directory");
        }
        progress((query ? "Searching filenames in " : "Listing ") + (start.path || "the selected folder"));
        const queue = [start.path];
        const items = [];
        let examined = 0;
        let matched = 0;
        for (let i = 0; i < queue.length; i++) {
            if (i >= 128) {
                return { items, limited: true };
            }
            const dir = queue[i]!;
            const handle = await opendir(await resolve(dir)).catch(() => null);
            if (!handle) {
                continue;
            }
            for await (const child of handle) {
                signal.throwIfAborted();
                if (++examined > 4000) {
                    return { items, limited: true };
                }
                const name = child.name;
                const path = dir ? dir + "/" + name : name;
                if (
                    name.startsWith(".") ||
                    name.startsWith("~$") ||
                    /[:\\\x00-\x1f]/.test(name) ||
                    path.length > 420 ||
                    child.isSymbolicLink()
                ) {
                    continue;
                }
                const folder = child.isDirectory();
                if (folder ? excludedFolder(name, includeBuild) : !child.isFile() || !documentFile.test(name)) {
                    continue;
                }
                if (query && folder) {
                    queue.push(path);
                }
                if (query && (folder || !name.toLowerCase().includes(query.toLowerCase()))) {
                    continue;
                }
                if (matched++ < offset) {
                    continue;
                }
                if (items.length === 40) {
                    return { items, nextOffset: offset + items.length };
                }
                let id = ids.get(path);
                if (id === undefined) {
                    id = entries.push({ path, directory: folder }) - 1;
                    ids.set(path, id);
                }
                items.push({ id, path, type: folder ? "directory" : "file" });
            }
        }
        return { items };
    }

    async function read(path: string) {
        const absolute = await resolve(path);
        const before = await lstat(absolute);
        if (!before.isFile() || before.size > Math.min(bytesLeft, 10 * megabyte)) {
            throw new Error("Invalid file");
        }
        const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
            const stat = await handle.stat();
            if (
                !stat.isFile() ||
                stat.ino !== before.ino ||
                stat.dev !== before.dev ||
                stat.size !== before.size ||
                (await resolve(path)) !== absolute
            ) {
                throw new Error("Changed file");
            }
            const bytes = new Uint8Array(stat.size);
            bytesLeft -= bytes.length;
            let offset = 0;
            while (offset < bytes.length) {
                signal.throwIfAborted();
                const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
                if (!bytesRead) {
                    throw new Error("Short read");
                }
                offset += bytesRead;
            }
            return { file: path, bytes };
        } finally {
            await handle.close();
        }
    }

    async function readDocuments(selection: number[]) {
        const empty = { approved: [], remainingFiles: limit };
        if (!limit || waiting) {
            return empty;
        }
        const files: { file: string; bytes: Uint8Array }[] = [];
        for (const id of selection) {
            const entry = entries[id];
            if (!entry || entry.directory || requested.has(id)) {
                continue;
            }
            requested.add(id);
            progress("Reading · " + entry.path);
            try {
                files.push(await read(entry.path));
            } catch {
                progress("Skipped unavailable or oversized file · " + entry.path);
            }
        }
        signal.throwIfAborted();
        if (!files.length) {
            return empty;
        }
        const ticket = crypto.randomUUID();
        const allowed = new Set(files.map((f) => f.file));
        const extracted = await new Promise<ResumeDocument[]>((accept, reject) => {
            const cancel = () => {
                waiting = undefined;
                reject(signal.reason);
            };
            signal.addEventListener("abort", cancel, { once: true });
            waiting = (raw) => {
                if (
                    signal.aborted ||
                    !raw ||
                    typeof raw !== "object" ||
                    !("ticket" in raw) ||
                    raw.ticket !== ticket ||
                    !("documents" in raw)
                ) {
                    return false;
                }
                const parsed = extractedDocumentSchema.array().max(files.length).safeParse(raw.documents);
                if (
                    !parsed.success ||
                    parsed.data.some((doc) => !allowed.has(doc.file)) ||
                    new Set(parsed.data.map((doc) => doc.file)).size !== parsed.data.length
                ) {
                    return false;
                }
                waiting = undefined;
                signal.removeEventListener("abort", cancel);
                accept(parsed.data);
                return true;
            };
            send({ kind: "extract", ticket, files });
        });
        signal.throwIfAborted();
        const approved = [];
        for (const doc of extracted) {
            if (!limit) {
                break;
            }
            const hash = fingerprint(doc);
            if (seen.has(hash)) {
                progress("Skipped duplicate · " + doc.file);
                continue;
            }
            seen.add(hash);
            limit--;
            approved.push({ id: ids.get(doc.file)!, doc });
            progress("Sharing text · " + doc.file);
        }
        for (const { file } of files) {
            if (!extracted.some((doc) => doc.file === file)) {
                progress("Skipped unreadable document · " + file);
            }
        }
        progress("Discovery Agent is deciding what to explore next…");
        return { approved, remainingFiles: limit };
    }
    return { list, readDocuments, answer: (raw: unknown) => waiting?.(raw) ?? false };
}
