/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Answers
 * @description Editor
 */

import { lifetimes, type Lifetime } from "@get-hired/career-profile/answers";
import { SudoButton } from "@sudoui-react/button/styled";
import type { AnswerEdit } from "./use-answers.ts";

export function AnswerEditor({
    editing,
    edit,
    save,
    busy,
}: {
    editing: AnswerEdit;
    edit(draft?: AnswerEdit): void;
    save(draft: AnswerEdit): Promise<void>;
    busy: boolean;
}) {
    return (
        <form
            className="cp-editor"
            onSubmit={(event) => {
                event.preventDefault();
                void save(editing).catch(reportError);
            }}
        >
            {editing.removing ? (
                <p>Remove this saved answer? Existing website entries will stay unchanged.</p>
            ) : (
                <>
                    <label>
                        Saved answer
                        <textarea
                            autoFocus
                            required
                            rows={3}
                            maxLength={5000}
                            value={editing.text}
                            onChange={(e) => void edit({ ...editing, text: e.target.value })}
                        />
                    </label>
                    <label>
                        Ask again
                        <select
                            value={editing.lifetime}
                            onChange={(e) => void edit({ ...editing, lifetime: e.target.value as Lifetime })}
                        >
                            {lifetimes.map((t) => (
                                <option
                                    key={t}
                                    value={t}
                                >
                                    {t === "always" ? "No scheduled reminder" : "After " + t + " days"}
                                </option>
                            ))}
                        </select>
                    </label>
                </>
            )}
            <div className="cp-row">
                <button
                    type="button"
                    className="cp-link"
                    disabled={busy}
                    onClick={() => void edit(undefined)}
                >
                    Cancel
                </button>
                <SudoButton
                    size="small"
                    type="submit"
                    isDisabled={busy || (!editing.removing && !editing.text.trim())}
                >
                    {editing.removing ? "Confirm removal" : "Save answer"}
                </SudoButton>
            </div>
        </form>
    );
}
