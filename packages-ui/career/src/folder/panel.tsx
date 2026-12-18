/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Folder
 * @description Panel
 */

import { SudoButton } from "@sudoui-react/button/styled";
import type { ReactNode } from "react";

export interface FolderProps {
    close(): void;
    previousId: string | null;
    sourceCount: number;
    limit: number;
}

export function BuildOption({
    disabled,
    checked,
    onChange,
}: {
    disabled: boolean;
    checked: boolean;
    onChange(value: boolean): void;
}) {
    return (
        <label className="cp-check">
            <input
                type="checkbox"
                disabled={disabled}
                checked={checked}
                onChange={(event) => void onChange(event.target.checked)}
            />
            Include build folders (dist, build, out and target)
        </label>
    );
}
export function FolderPanel({
    close,
    previousId,
    sourceCount,
    limit,
    busy,
    error,
    children,
}: FolderProps & { busy: boolean; error: string; children?: ReactNode }) {
    return (
        <article className="cp cp-import">
            <div className="cp-row cp-heading">
                <div>
                    <h1 tabIndex={-1}>Explore folder</h1>
                    <p>Review suggested changes before adding them to your profile.</p>
                </div>
                <SudoButton
                    type="button"
                    variant="outline"
                    isDisabled={busy}
                    onClick={close}
                >
                    {previousId ? "Back to review" : "Back to profile"}
                </SudoButton>
            </div>
            <section className="cp-panel cp-editor">
                {previousId && <p>New suggestions will join your saved review of {sourceCount} documents.</p>}

                {limit === 0 ? <p role="status">This review is full. Finish it before adding more files.</p> : children}
                {error && (
                    <div
                        className="cp-alert"
                        role="alert"
                    >
                        {error}
                    </div>
                )}
            </section>
        </article>
    );
}
