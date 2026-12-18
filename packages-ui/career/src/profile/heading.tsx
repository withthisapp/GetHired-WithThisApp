/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Heading
 */

import { SudoButton } from "@sudoui-react/button/styled";
import { ArrowLeft, FileUp, FolderSearch } from "lucide-react";
import { sections } from "../overview.tsx";
import type { ProfileNavigation } from "./use-profile.ts";
import type { useImport } from "./use-import.ts";
import type { Ref } from "react";

export function ProfileHeading({
    navigation,
    heading,
    asking,
    busy,
    pending,
    openImport,
}: {
    navigation: Pick<ProfileNavigation, "view" | "kind" | "home" | "browsing" | "canGoBack">;
    heading: Ref<HTMLHeadingElement>;
    asking: boolean;
    busy: boolean;
    pending: boolean;
    openImport: ReturnType<typeof useImport>["openImport"];
}) {
    const { view, kind, home, browsing, canGoBack } = navigation;
    let title;
    if (view === "details") {
        title = "Personal information";
    } else if (view === "preview") {
        title = "Confirmed highlights";
    } else if (view === "library") {
        title = "Skills";
    } else if (asking) {
        title = "Profile review";
    } else if (browsing) {
        title = sections[kind].title;
    } else {
        title = "Career profile";
    }

    return (
        <div className="cp-row cp-heading">
            <h1
                tabIndex={-1}
                ref={heading}
            >
                {title}
            </h1>
            {view === "home" && !asking && (
                <div className="cp-row cp-tools">
                    <SudoButton
                        type="button"
                        variant="outline"
                        isDisabled={busy}
                        onClick={(event) => void openImport(event.currentTarget, "folder")}
                    >
                        <FolderSearch size={16} />
                        Explore folder
                    </SudoButton>
                    <SudoButton
                        type="button"
                        isDisabled={busy}
                        onClick={(event) => void openImport(event.currentTarget, "resume")}
                    >
                        <FileUp size={16} />
                        {pending ? "Review import" : "Import resume"}
                    </SudoButton>
                </div>
            )}
            {canGoBack && (
                <button
                    type="button"
                    className="cp-link"
                    disabled={busy}
                    onClick={home}
                >
                    <ArrowLeft size={15} />
                    Back to profile
                </button>
            )}
        </div>
    );
}
