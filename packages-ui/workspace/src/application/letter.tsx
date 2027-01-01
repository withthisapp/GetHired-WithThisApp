/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Letter
 */

import { sameTarget, documentTarget, type Field, type Letter } from "@get-hired/career-application";
import type { FormProps } from "./state.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import { Sources } from "./sources.tsx";

export function LetterEditor({
    draft,
    update,
    jobId,
    letter,
    run,
    busy,
    slot,
    documents = false,
}: {
    draft: FormProps["draft"];
    update: FormProps["update"];
    jobId: string;
    letter: Letter;
    run: FormProps["run"];
    busy: boolean;
    slot?: Field | undefined;
    documents?: boolean | undefined;
}) {
    const text = draft.letter?.id === letter.id ? draft.letter.text : letter.text;
    const setText = (value: string) =>
        void update({ letter: value === letter.text ? undefined : { id: letter.id, text: value } });
    const dirty = text !== letter.text;
    const matches = slot && sameTarget(documentTarget(slot), letter.target);
    return (
        <>
            <textarea
                aria-label="Cover letter"
                rows={12}
                disabled={busy}
                maxLength={letter.target.limit}
                value={text}
                onChange={(event) => void setText(event.target.value)}
            />
            <small>
                {text.length} / {letter.target.limit} characters
                {dirty && " · Unsaved edit · Saving clears generated citations"}
            </small>
            {!dirty && !!letter.passages.length && (
                <details>
                    <summary>Review sources</summary>
                    {letter.passages
                        .filter((p) => p.sources.length)
                        .map((p, index) => (
                            <div key={index}>
                                <p>{p.text}</p>
                                <Sources items={p.sources} />
                            </div>
                        ))}
                </details>
            )}
            <div className="ga-row">
                {dirty ? (
                    <>
                        <SudoButton
                            type="button"
                            size="small"
                            isDisabled={busy || !text.trim()}
                            onClick={() => void run({ action: "editLetter", jobId, expected: letter.id, text })}
                        >
                            Save letter
                        </SudoButton>
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy}
                            onClick={() => void setText(letter.text)}
                        >
                            Discard changes
                        </button>
                    </>
                ) : (
                    <>
                        {slot && !matches && (
                            <SudoButton
                                type="button"
                                size="small"
                                isDisabled={busy}
                                onClick={() =>
                                    void run({ action: "letter", id: slot.id, jobId, documents, preview: true })
                                }
                            >
                                Adapt to this field
                            </SudoButton>
                        )}
                        {slot && matches && (
                            <SudoButton
                                type="button"
                                size="small"
                                isDisabled={busy}
                                onClick={() =>
                                    void run({ action: "letter", id: slot.id, jobId, reviewed: letter.id, documents })
                                }
                            >
                                {slot.kind === "textarea" ? "Fill reviewed letter" : "Attach reviewed PDF"}
                            </SudoButton>
                        )}
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy}
                            onClick={() => void run({ action: "exportLetter", jobId, expected: letter.id })}
                        >
                            Save PDF
                        </button>
                        <button
                            type="button"
                            className="ga-link"
                            disabled={busy}
                            onClick={() => void run({ action: "composeLetter", jobId, regenerate: true })}
                        >
                            Redraft
                        </button>
                    </>
                )}
            </div>
        </>
    );
}
