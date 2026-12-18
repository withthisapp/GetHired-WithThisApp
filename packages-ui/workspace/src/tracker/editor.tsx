/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Editor
 */

import { stages, type RecordDetail, type Stage } from "@get-hired/career-application";
import type { RecordDialogState } from "./use-records.ts";
function formText(value: FormDataEntryValue | null) {
    return typeof value === "string" ? value : "";
}

type EditorProps = Pick<RecordDialogState, "busy" | "change">;
export function NewRecord({ busy, change }: EditorProps) {
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const input = (name: string) => formText(data.get(name) ?? "").trim();
                void change({
                    action: "save",
                    source: {
                        employer: input("company"),
                        title: input("title"),
                        url: input("url"),
                        location: input("location"),
                        description: input("description"),
                    },
                });
            }}
        >
            <label>
                Company
                <input
                    required
                    name="company"
                    maxLength={300}
                />
            </label>
            <label>
                Position
                <input
                    required
                    name="title"
                    maxLength={300}
                />
            </label>
            <label>
                Location
                <input
                    name="location"
                    maxLength={240}
                />
            </label>
            <label>
                Job link
                <input
                    type="url"
                    placeholder="https://"
                    pattern="https://.+"
                    name="url"
                    maxLength={4096}
                />
            </label>
            <label>
                Job description
                <textarea
                    name="description"
                    rows={6}
                    maxLength={16000}
                />
            </label>
            <small>
                Existing matching job links open their most recent application. Files and notes stay in your local
                database.
            </small>
            <button
                className="at-primary"
                disabled={busy}
            >
                Save application
            </button>
        </form>
    );
}
export function EditRecord({ item, busy, change }: EditorProps & { item: RecordDetail }) {
    return (
        <form
            key={item.id}
            onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                void change({
                    action: "edit",
                    id: item.id,
                    status: data.get("status") as Stage,
                    notes: formText(data.get("notes")),
                    followUp: formText(data.get("followUp")),
                    resume: item.hasPDF ? undefined : formText(data.get("resume")).trim(),
                });
            }}
        >
            <div className="at-row">
                <label>
                    Status
                    <select
                        name="status"
                        defaultValue={item.status}
                    >
                        {stages.map((option) => (
                            <option key={option}>{option}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Follow up on
                    <input
                        type="date"
                        name="followUp"
                        defaultValue={item.followUp}
                    />
                </label>
            </div>
            {!item.hasPDF && (
                <label>
                    Resume version
                    <input
                        name="resume"
                        maxLength={150}
                        defaultValue={item.resume}
                        placeholder="Optional version label"
                    />
                </label>
            )}
            <label>
                Notes
                <textarea
                    rows={3}
                    name="notes"
                    maxLength={10000}
                    defaultValue={item.notes}
                />
            </label>
            <button
                className="at-primary"
                disabled={busy}
            >
                Save changes
            </button>
        </form>
    );
}
