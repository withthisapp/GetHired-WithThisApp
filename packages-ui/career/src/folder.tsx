/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Folder
 */

import type { CareerAPI } from "@get-hired/career-profile";
import { folderLimit, reviewLimit, reviewSources, type Review } from "@get-hired/career-profile/import";
import { useEffect, useState } from "react";
import { LocalFolder } from "./folder/local.tsx";
import { AgentFolder } from "./folder/agent.tsx";
import { FolderPanel } from "./folder/panel.tsx";

export function FolderDiscovery({
    career,
    previous,
    close,
    done,
}: {
    career: CareerAPI;
    previous: Review | null;
    close: () => void;
    done: (result: Review) => void;
}) {
    const [offline, setOffline] = useState(true);
    const sources = previous ? reviewSources(previous.draft) : [];
    const limit = Math.min(folderLimit, reviewLimit - sources.length);

    const panel = { close, previousId: previous?.draft.id ?? null, sourceCount: sources.length, limit };
    useEffect(() => () => void career.cancelImport(), [career]);
    if (!limit) {
        return (
            <FolderPanel
                {...panel}
                busy={false}
                error=""
            />
        );
    }
    if (offline) {
        return (
            <LocalFolder
                {...panel}
                career={career}
                done={done}
                sources={sources}
                onAgent={() => void setOffline(false)}
            />
        );
    }
    return (
        <AgentFolder
            {...panel}
            career={career}
            done={done}
            onLocal={() => void setOffline(true)}
        />
    );
}
