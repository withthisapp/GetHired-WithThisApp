/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Ipc
 * @description Discovery
 */

import { discover, discoverLocally, extractResume } from "@get-hired/agent-assistant/import";
import { AssistantError } from "@get-hired/agent-assistant/service";
import { folderSchema, reviewLimit, reviewSources, type ImportResult } from "@get-hired/career-profile/import";
import { localDraft } from "@get-hired/career-profile/local";
import type { openUsageStore } from "@get-hired/agent-settings/usage";
import { BrowserWindow, dialog } from "electron";
import { realpath } from "node:fs/promises";
import { basename } from "node:path";
import { createDiscovery, fingerprint } from "../discovery.ts";
import type { FeatureRoutes, RequestHandler, ShellIPC, Workflow } from "./shell.ts";

export function discoveryRoutes(
    ipc: ShellIPC,
    win: BrowserWindow,
    getUsage: () => ReturnType<typeof openUsageStore>,
    { getCareer, getKey, pool, record, invalidateTasks }: Workflow,
) {
    let importing: AbortController | undefined;
    const unavailable = { ok: false, message: "Could not access the local review. Try again." } as const;
    let grant: { token: string; root: string } | undefined;
    let discovery: ReturnType<typeof createDiscovery> | undefined;
    function cancelImport() {
        grant = undefined;
        importing?.abort();
    }
    ipc.onReset(cancelImport);

    const importResume: RequestHandler<"resume:import"> = async (input, mode: unknown) => {
        if (importing) {
            return unavailable;
        }
        importing = new AbortController();
        const { signal } = importing;
        try {
            const pending = getCareer().pendingImport();
            if (pending) {
                return { ok: true, review: pending };
            }
            if (mode === "local") {
                return { ok: true, review: getCareer().stageImport(localDraft(input)) };
            }
            if (mode !== "send-preview-to-openai") {
                return unavailable;
            }
            const key = await getKey();
            if (!key) {
                throw new AssistantError("Save or unlock your OpenAI API key in Settings first.");
            }
            const draft = await pool.run({ label: "Import resume", priority: 1, controller: importing }, (ticket) =>
                extractResume({ ...ticket, key, record }, input),
            );
            signal.throwIfAborted();
            return { ok: true, review: getCareer().stageImport(draft) };
        } catch (error) {
            const getImportMessage = () => {
                if (signal.aborted) {
                    return "Import cancelled.";
                }
                if (error instanceof AssistantError) {
                    return error.message;
                }
                return "Could not prepare a review. Check the resume text and try again.";
            };
            return {
                ok: false,
                message: getImportMessage(),
            };
        } finally {
            importing = undefined;
        }
    };

    async function choose() {
        if (importing) {
            return null;
        }
        grant = undefined;
        const result = await dialog.showOpenDialog(win, { properties: ["openDirectory", "dontAddToRecent"] });
        if (result.canceled || !result.filePaths.length || win.isDestroyed()) {
            return null;
        }
        const root = await realpath(result.filePaths[0]!);
        grant = { token: crypto.randomUUID(), root };
        return { token: grant.token, name: basename(root) || "Selected folder" };
    }

    const startDiscovery: RequestHandler<"resume:discover"> = async (
        token,
        previous,
        consent: unknown,
        includeBuild,
    ) => {
        if (importing || !grant || grant.token !== token || consent !== "share-relative-names-and-document-text") {
            return unavailable;
        }
        const { root } = grant;
        grant = undefined;
        importing = new AbortController();
        const { signal } = importing;
        try {
            const pending = getCareer().pendingImport()?.draft;
            const sources = pending ? reviewSources(pending) : [];
            if ((pending?.id ?? null) !== previous || sources.length >= reviewLimit) {
                return { ok: false, message: "Review changed or full. Reopen it before adding files." };
            }
            discovery = createDiscovery(
                root,
                reviewLimit - sources.length,
                sources,
                signal,
                (update) => {
                    signal.throwIfAborted();
                    ipc.emit("resume:progress", update);
                },
                includeBuild === true,
            );
            const check = () => {
                if ((getCareer().pendingImport()?.draft.id ?? null) !== previous) {
                    throw new AssistantError("Review changed. Start again.");
                }
            };
            const session = discovery;
            const { documents, drafts, omitted } = await pool.run(
                { label: "Explore folder", priority: 3, controller: importing },
                (ticket) => discover({ ...ticket, key: getKey, record, check }, session),
            );
            signal.throwIfAborted();
            if (!drafts.length) {
                return {
                    ok: false,
                    message: "No verifiable details found. Your previous review is unchanged.",
                };
            }
            const hashes = new Map(documents.map((doc) => [doc.file, fingerprint(doc)]));
            for (const draft of drafts) {
                draft.fingerprint = hashes.get(draft.file);
            }
            return { ok: true, review: getCareer().mergeImport(previous, drafts, omitted) };
        } catch (error) {
            const getDiscoveryMessage = () => {
                if (signal.aborted) {
                    return "Discovery cancelled. Your previous review is unchanged.";
                }
                if (error instanceof AssistantError) {
                    return error.message;
                }
                return "Discovery stopped. Your previous review is unchanged.";
            };
            return {
                ok: false,
                message: getDiscoveryMessage(),
            };
        } finally {
            discovery = undefined;
            importing = undefined;
        }
    };

    function reviewFolder(input: unknown): ImportResult {
        if (importing) {
            return unavailable;
        }
        const parsed = folderSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: "Check the selected files and text limits." };
        }
        const { previous, documents } = parsed.data;
        try {
            const pending = getCareer().pendingImport()?.draft;
            const sources = pending ? reviewSources(pending) : [];
            if ((pending?.id ?? null) !== previous || sources.length + documents.length > reviewLimit) {
                return {
                    ok: false,
                    message: "The review changed or is full. Reopen the review before adding files.",
                };
            }
            const hashes = new Map(documents.map((doc) => [doc.file, fingerprint(doc)]));
            if (
                hashes.size !== documents.length ||
                new Set(hashes.values()).size !== documents.length ||
                sources.some((s) => s.fingerprint && [...hashes.values()].includes(s.fingerprint))
            ) {
                return { ok: false, message: "Remove identical documents or files already in this review." };
            }
            const { drafts, omitted } = discoverLocally(documents);
            if (!drafts.length) {
                return { ok: false, message: "No supported details found. Check the previews and try again." };
            }
            for (const draft of drafts) {
                draft.fingerprint = hashes.get(draft.file);
            }
            return { ok: true, review: getCareer().mergeImport(previous, drafts, omitted) };
        } catch {
            return unavailable;
        }
    }

    const confirm: RequestHandler<"resume:confirm"> = (decision) => {
        const failure = { ok: false, reason: "unavailable" } as const;
        try {
            const result = getCareer().confirmImport(decision);
            if (result.ok) {
                invalidateTasks();
            }
            if (result.ok && result.fingerprints?.length) {
                try {
                    getUsage().remember(result.fingerprints);
                } catch {
                    console.warn("Could not update the local discovery history.");
                }
            }
            return result;
        } catch {
            return failure;
        }
    };

    return {
        requests: {
            "resume:pending": (): ImportResult => {
                try {
                    return { ok: true, review: getCareer().pendingImport() };
                } catch {
                    return unavailable;
                }
            },
            "resume:import": importResume,
            "resume:reviewed": (hashes) => {
                if (
                    !Array.isArray(hashes) ||
                    hashes.length > 40 ||
                    !hashes.every((h) => typeof h === "string" && /^[0-9a-f]{64}$/.test(h))
                ) {
                    return [];
                }
                try {
                    return getUsage().reviewed(hashes);
                } catch {
                    return [];
                }
            },
            "resume:choose": choose,
            "resume:answer": (answer) => discovery?.answer(answer) ?? false,
            "resume:discover": startDiscovery,
            "resume:folder": reviewFolder,
            "resume:discard": (id) => {
                try {
                    return getCareer().discardImport(id);
                } catch {
                    return false;
                }
            },
            "resume:confirm": confirm,
        },
        commands: {
            "resume:cancel": cancelImport,
        },
    } satisfies FeatureRoutes;
}
