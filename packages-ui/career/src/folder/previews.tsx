/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Folder
 * @description Previews
 */

import { folderCharacters, type ResumeDocument } from "@get-hired/career-profile/import";
import { SudoButton } from "@sudoui-react/button/styled";
import { selection, suggested, type Scan } from "./selection.ts";
export function DocumentPreviews({
    scan,
    selected,
    limit,
    busy,
    select,
    edit,
    prepareLocal,
}: {
    scan: Scan;
    selected: number[];
    limit: number;
    busy: boolean;
    select(indices: number[]): void;
    edit(index: number, page: number, value: string): void;
    prepareLocal(documents: ResumeDocument[]): Promise<unknown>;
}) {
    const { documents, valid, characters } = selection(scan, selected, limit);
    return (
        <>
            <div>
                <h2>{scan.candidates.length} documents available</h2>
                <small>
                    {scan.duplicates} duplicate or already in review ·{" "}
                    {scan.candidates.filter((doc) => doc.reviewed).length} previously imported ·{" "}
                    {scan.skipped.length - scan.duplicates} unreadable or over limit
                </small>
                <p>
                    Choose up to {limit} files. Expand each preview to check or edit the text. Previously imported
                    documents can be selected again.
                </p>
                {scan.remaining > 0 && (
                    <p className="cp-conflict">
                        {scan.remaining} files beyond the scan limit. Choose a smaller folder to include them.
                    </p>
                )}
                {!!scan.skipped.length && (
                    <details>
                        <summary>{scan.skipped.length} skipped files</summary>
                        {scan.skipped.map((line) => (
                            <p key={line}>{line}</p>
                        ))}
                    </details>
                )}
            </div>
            {!!scan.candidates.length && (
                <>
                    <div className="cp-row cp-select">
                        <span role="status">
                            {selected.length} selected · {characters.toLocaleString()} /{" "}
                            {folderCharacters.toLocaleString()} characters
                        </span>
                        <button
                            type="button"
                            disabled={busy}
                            className="cp-link"
                            onClick={() => void select(suggested(scan, limit))}
                        >
                            Select suggested
                        </button>
                        <button type="button" disabled={busy} className="cp-link" onClick={() => void select([])}>
                            Clear
                        </button>
                    </div>
                    <fieldset className="cp-documents" disabled={busy}>
                        <legend>Document previews</legend>
                        {scan.candidates.map(({ doc, score, reviewed }, i) => {
                            const getCandidateStatus = () => {
                                if (reviewed) {
                                    return "Previously imported";
                                }
                                if (score) {
                                    return "Suggested";
                                }
                                return "Other";
                            };
                            return (
                                <div key={doc.file}>
                                    <label className="cp-check">
                                        <input
                                            type="checkbox"
                                            checked={selected.includes(i)}
                                            onChange={(e) =>
                                                void select(
                                                    e.target.checked
                                                        ? [...selected, i]
                                                        : selected.filter((n) => n !== i),
                                                )
                                            }
                                        />
                                        {doc.file}
                                        <small>{getCandidateStatus()}</small>
                                    </label>
                                    <details>
                                        <summary>
                                            Preview · {doc.pages.join("").length.toLocaleString()} characters
                                        </summary>
                                        {doc.pages.map((page, n) => (
                                            <label key={n}>
                                                {doc.file} · Page {n + 1} of {doc.pages.length}
                                                <textarea
                                                    rows={7}
                                                    value={page}
                                                    spellCheck={false}
                                                    onChange={(e) => void edit(i, n, e.target.value)}
                                                />
                                            </label>
                                        ))}
                                    </details>
                                </div>
                            );
                        })}
                    </fieldset>
                    {!!selected.length && !valid && (
                        <p role="alert" className="cp-error">
                            Check the selection limit and remove empty previews. JSON and YAML allow 80,000 characters
                            each, other files 40,000.
                        </p>
                    )}
                    <div className="cp-method">
                        <h2>On this device</h2>
                        <p>Extract labeled contacts, structured experience, bullets and skills without an API key.</p>
                        <SudoButton
                            type="button"
                            variant="outline"
                            isDisabled={!valid || busy}
                            onClick={() => void prepareLocal(documents)}
                        >
                            Review locally
                        </SudoButton>
                    </div>
                </>
            )}
        </>
    );
}
