/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Main
 * @description Discovery
 */

import { documentFile, excludedFolder, folderCharacters, folderLimit, folderSchema, type DiscoveryEvent, type ResumeDocument,
    type SourceDraft } from "@get-hired/career-profile/import";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, relative } from "node:path";

const megabyte = 1024 * 1024;
export const fingerprint = (doc: ResumeDocument) => createHash("sha256").update(JSON.stringify(doc.pages)).digest("hex");

type Entry = { path: string; directory: boolean };

// Only the native picker supplies a root. Tool calls reference entries already
// returned by this session. No model or renderer string is used to open a path.
export function createDiscovery(root: string, slots: number, previous: SourceDraft[], signal: AbortSignal,
    send: (event: DiscoveryEvent) => void, includeBuild = false) {
    const entries: Entry[] = [{ path: "", directory: true }];
    const ids = new Map<string, number>();
    const requested = new Set<number>();
    const seen = new Set(previous.map(d => d.fingerprint));
    let bytesLeft = 40 * megabyte;
    let characters = folderCharacters;
    let limit = Math.min(slots, folderLimit);
    let waiting: ((raw: unknown) => boolean) | undefined;
    const progress = (message: string) => send({ kind: "activity", message });

    async function resolve(path: string) {
        signal.throwIfAborted();
        const absolute = join(root, path);
        const actual = await realpath(absolute);
        if (actual !== absolute || relative(root, actual).split(/[\\/]/).includes("..")) throw new Error("Outside folder");
        return absolute;
    }

    async function list(directory: number, offset: number, query?: string) {
        const start = entries[directory];
        if (!start?.directory || offset > 4000) throw new Error("Unknown directory");
        progress((query ? "Searching filenames in " : "Listing ") + (start.path || "the selected folder"));
        const queue = [start.path];
        const items = [];
        let examined = 0;
        let matched = 0;
        for (let i = 0; i < queue.length; i++) {
            if (i >= 128) return { items, limited: true };
            const dir = queue[i];
            const handle = await opendir(await resolve(dir)).catch(() => null);
            if (!handle) continue;
            for await (const child of handle) {
                signal.throwIfAborted();
                if (++examined > 4000) return { items, limited: true };
                const name = child.name;
                const path = dir ? dir + "/" + name : name;
                if (name.startsWith(".") || name.startsWith("~$") || /[:\\\x00-\x1f]/.test(name) ||
                    path.length > 420 || child.isSymbolicLink()) continue;
                const folder = child.isDirectory();
                if (folder ? excludedFolder(name, includeBuild) : !child.isFile() || !documentFile.test(name)) continue;
                if (query && folder) queue.push(path);
                if (query && (folder || !name.toLowerCase().includes(query.toLowerCase()))) continue;
                if (matched++ < offset) continue;
                if (items.length === 40) return { items, nextOffset: offset + items.length };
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
        if (!before.isFile() || before.size > Math.min(bytesLeft, 10 * megabyte)) throw new Error("Invalid file");
        const handle = await open(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        try {
            const stat = await handle.stat();
            if (!stat.isFile() || stat.ino !== before.ino || stat.dev !== before.dev || stat.size !== before.size ||
                await resolve(path) !== absolute) throw new Error("Changed file");
            const bytes = new Uint8Array(stat.size);
            bytesLeft -= bytes.length;
            let offset = 0;
            while (offset < bytes.length) {
                signal.throwIfAborted();
                const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
                if (!bytesRead) throw new Error("Short read");
                offset += bytesRead;
            }
            return { file: path, bytes };
        } finally { await handle.close(); }
    }

    async function review(selection: number[]) {
        const empty = { approved: [], remainingFiles: limit, remainingCharacters: characters };
        if (!limit || !characters || waiting) return empty;
        const files: { file: string; bytes: Uint8Array }[] = [];
        for (const id of selection) {
            const entry = entries[id];
            if (!entry || entry.directory || requested.has(id)) continue;
            requested.add(id);
            progress("Preparing local preview · " + entry.path);
            try { files.push(await read(entry.path)); }
            catch { progress("Skipped unavailable or oversized file · " + entry.path); }
        }
        signal.throwIfAborted();
        if (!files.length) return empty;
        const ticket = crypto.randomUUID();
        const allowed = new Set(files.map(f => f.file));
        const approved = await new Promise<ResumeDocument[]>((accept, reject) => {
            const cancel = () => { waiting = undefined; reject(signal.reason); };
            signal.addEventListener("abort", cancel, { once: true });
            waiting = raw => {
                if (signal.aborted || !raw || typeof raw !== "object" || !("ticket" in raw) || raw.ticket !== ticket ||
                    !("mode" in raw)) return false;
                let docs: ResumeDocument[] = [];
                if (raw.mode === "send-selected-previews-to-openai" && "documents" in raw) {
                    const parsed = folderSchema.safeParse({ previous: null, documents: raw.documents });
                    if (!parsed.success) return false;
                    docs = parsed.data.documents;
                    const hashes = docs.map(fingerprint);
                    const size = docs.reduce((n, doc) => n + doc.pages.join("").length, 0);
                    if (docs.length > limit || size > characters || docs.some(d => !allowed.has(d.file)) ||
                        new Set(docs.map(d => d.file)).size !== docs.length || new Set(hashes).size !== docs.length ||
                        hashes.some(hash => seen.has(hash))) return false;
                    for (const hash of hashes) seen.add(hash);
                    characters -= size;
                    limit -= docs.length;
                } else if (raw.mode !== "skip") return false;
                waiting = undefined;
                signal.removeEventListener("abort", cancel);
                accept(docs);
                return true;
            };
            send({ kind: "preview", ticket, files, limit, characters });
        });
        progress("Discovery Agent is deciding what to explore next…");
        return { approved: approved.map(doc => ({ id: ids.get(doc.file)!, doc })),
            remainingFiles: limit, remainingCharacters: characters };
    }
    return { list, review, answer: (raw: unknown) => waiting?.(raw) ?? false };
}
