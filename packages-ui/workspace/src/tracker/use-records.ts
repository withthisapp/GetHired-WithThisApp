/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Use Records
 */

import type { RecordDetail, Stage, Tracked, TrackerCommand, TrackerReplies } from "@get-hired/career-application";
import type { AssistantAPI } from "@get-hired/agent-assistant";
import { useEffect, useState, useEffectEvent } from "react";

type Change = Extract<TrackerCommand, { action: "save" | "attach" | "remove" | "edit" }>;
export function useRecords(
    assistant: Pick<AssistantAPI, "track">,
    initial: string | undefined,
    refreshDue: () => void,
) {
    const [records, show] = useState<Tracked[]>();
    const [selection, select] = useState<RecordDetail | "new">();
    const item = selection === "new" ? undefined : selection;
    const [bytes, preview] = useState<Uint8Array>();
    const [busy, wait] = useState(false);
    const [error, warn] = useState("");
    const [notice, inform] = useState("");
    const request = async <C extends TrackerCommand>(command: C): Promise<TrackerReplies[C["action"]]> => {
        const result = await assistant.track(command).catch(() => {
            throw new Error("Application history unavailable.");
        });
        if ("error" in result) {
            throw new Error(result.error);
        }
        return result;
    };
    async function run(work: () => Promise<void>) {
        wait(true);
        warn("");
        inform("");
        try {
            await work();
        } catch (e) {
            warn(e instanceof Error ? e.message : "Unable to update this application.");
        } finally {
            wait(false);
        }
    }
    async function load() {
        show((await request({ action: "list" })).records);
        refreshDue();
    }
    function open(id: string) {
        void run(async () => {
            select((await request({ action: "detail", id })).item);
        });
    }
    function create() {
        select("new");
        warn("");
    }
    function close() {
        select(undefined);
        preview(undefined);
        inform("");
        warn("");
    }
    async function change(command: Change) {
        await run(async () => {
            const result = await request(command);
            if ("cancelled" in result) {
                return;
            }
            if ("removed" in result) {
                close();
            } else if ("match" in result && !("item" in result)) {
                select(undefined);
                select((await request({ action: "detail", id: result.match.id })).item);
            } else if ("item" in result) {
                select(result.item);
                if (command.action === "attach") {
                    preview(undefined);
                }
                inform("Changes saved.");
            }
            await load();
        });
    }
    function loadSelection() {
        void run(async () => {
            await load();
            if (initial) {
                select((await request({ action: "detail", id: initial })).item);
            }
        });
    }
    const onLoad = useEffectEvent(loadSelection);
    useEffect(() => {
        onLoad();
    }, [initial, assistant]);

    function move(id: string, status: Stage) {
        void run(async () => {
            await request({ action: "edit", id, status });
            await load();
        });
    }
    function togglePDF() {
        if (!item || bytes) {
            preview(undefined);
            return;
        }
        void run(async () => {
            preview((await request({ action: "pdf", id: item.id })).bytes);
        });
    }
    return {
        records,
        retry: loadSelection,
        busy,
        error,
        open,
        create,
        move,
        dialog: selection && { item, busy, error, notice, bytes, close, change, togglePDF },
    };
}
export type RecordDialogState = NonNullable<ReturnType<typeof useRecords>["dialog"]>;
