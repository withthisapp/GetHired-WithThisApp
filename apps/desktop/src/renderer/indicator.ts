/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Renderer
 * @description Indicator
 */

import type { ApplicationAction, ApplicationIndicator, ApplicationQuestion } from "@get-hired/browser-core";
import "./indicator.css";

declare global {
    interface Window {
        indicator: {
            listen(callback: (view: ApplicationIndicator | null, revision: number) => void): void;
            act(revision: number, action: ApplicationAction): void;
        };
    }
}

const summary = document.querySelector<HTMLButtonElement>("#summary")!;
const title = document.getElementById("title")!;
const detail = document.getElementById("detail")!;
const task = document.querySelector<HTMLButtonElement>("#task")!;
const symbol = document.getElementById("symbol")!;
const details = document.getElementById("details")!;
const collapse = document.getElementById("collapse")!;
const form = document.querySelector<HTMLFormElement>("#answers")!;
const questions = document.getElementById("questions")!;
const message = document.getElementById("message")!;
const fill = document.querySelector<HTMLButtonElement>("#fill")!;
const footer = form.querySelector("footer")!;
let version = 0;
let pending = false;
function send(action: ApplicationAction) {
    window.indicator.act(version, action);
}
details.onclick = () => {
    if (!answers().length || window.confirm("Discard unsent quick answers and open application details?")) {
        send("details");
    }
};
collapse.onclick = () => void send("collapse");
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented) {
        send("collapse");
    }
});

function makeRow(q: ApplicationQuestion) {
    const row = document.createElement("div");
    row.className = "row";
    const line = document.createElement("div");
    line.className = "line";
    const id = "answer-" + q.key;
    const label = document.createElement("label");
    const text = q.hint ? q.label + " · " + q.hint : q.label;
    label.textContent = label.title = text;
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "find";
    locate.title = locate.ariaLabel = "Find on page · " + text;
    locate.textContent = "↗";
    locate.onclick = () => void send({ action: "locate", key: q.key });
    line.append(label);
    row.append(line);
    let input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined;
    let remember: HTMLInputElement | undefined;
    const { editor } = q;
    if (editor) {
        label.htmlFor = id;
        if (editor.remember) {
            const save = document.createElement("label");
            save.className = "remember";
            remember = document.createElement("input");
            remember.type = "checkbox";
            remember.checked = editor.remember !== "source";
            const caption = {
                source: "Set as default",
                profile: "Remember",
                job: "This job",
                company: "This company",
                shared: "Across jobs",
            }[editor.remember];
            remember.ariaLabel = caption + " · " + q.label;
            save.title =
                editor.remember === "profile" || editor.remember === "source"
                    ? "Save in My details after filling"
                    : "Remember after filling · " + caption;
            save.append(remember, caption);
            line.append(save);
        }
        if (editor.type === "select") {
            input = document.createElement("select");
            input.add(new Option(editor.options ? "Choose an option" : "Reading choices…", ""));
            for (const option of editor.options ?? []) {
                input.add(new Option(option, option));
            }
        } else {
            if (editor.type === "textarea") {
                input = document.createElement("textarea");
                input.rows = 1;
            } else {
                input = document.createElement("input");
                input.type = editor.type;
            }
            input.maxLength = editor.limit;
            input.placeholder = "Enter your answer";
        }
        input.id = id;
        row.append(input);
    } else {
        locate.textContent = "On site ↗";
        row.classList.add("on-site");
    }
    line.append(locate);
    return { row, input, remember, locate, signature: JSON.stringify(q) };
}

const rows = new Map<string, ReturnType<typeof makeRow>>();
function answers() {
    return Array.from(rows).flatMap(([key, row]) => {
        const value = row.input?.value.trim();
        return value ? [{ key, value, remember: !!row.remember?.checked }] : [];
    });
}
function updateButton() {
    const edits = answers();
    fill.disabled = pending || !edits.length;
    const saving = edits.filter((answer) => answer.remember).length;
    if (saving && saving < edits.length) {
        fill.textContent = "Fill " + edits.length + " · Save " + saving;
    } else {
        fill.textContent = saving ? "Save & fill" : "Fill answers";
    }
}
form.oninput = updateButton;
form.onsubmit = (event) => {
    event.preventDefault();
    const values = answers();
    if (pending || !values.length) {
        return;
    }
    send({ action: "fill", answers: values });
};

function display(list: ApplicationQuestion[], submitting = false) {
    const keep = new Set(list.map((item) => item.key));
    for (const [key, entry] of rows) {
        if (!keep.has(key)) {
            entry.row.remove();
            rows.delete(key);
        }
    }
    // Keep the actual input nodes across background scans, including IME
    // composition, selection and any edits that haven't been sent yet.
    for (const [index, q] of list.entries()) {
        const old = rows.get(q.key);
        let entry = old;
        if (!entry || entry.signature !== JSON.stringify(q)) {
            entry = makeRow(q);
            if (old?.input && entry.input && old.input.constructor === entry.input.constructor) {
                entry.input.value = old.input.value;
                if (entry.remember && old.remember && entry.remember.ariaLabel === old.remember.ariaLabel) {
                    entry.remember.checked = old.remember.checked;
                }
            }
            old?.row.remove();
            rows.set(q.key, entry);
        }
        if (questions.children[index] !== entry.row) {
            questions.insertBefore(entry.row, questions.children[index] ?? null);
        }
        entry.locate.disabled = pending;
        if (entry.input) {
            entry.input.disabled = submitting || (q.editor?.type === "select" && !q.editor.options);
        }
        if (entry.remember) {
            entry.remember.disabled = submitting;
        }
    }
    footer.hidden = !list.some((q) => q.editor);
    updateButton();
}

window.indicator.listen((view, revision) => {
    version = revision;
    if (!view) {
        display([]);
        message.textContent = "";
        return;
    }
    const { expanded, action } = view;
    const focused = document.activeElement;
    const list = expanded && (!!view.questions.length || !!view.message);
    pending = view.pending;
    document.body.classList.toggle("expanded", expanded);
    document.body.classList.toggle("list", list);
    if (title.textContent !== view.title) {
        title.textContent = view.title;
    }
    const subtitle = list ? "Missing answers" : view.detail;
    const secondary = expanded ? subtitle : "";
    if (detail.textContent !== secondary) {
        detail.textContent = secondary;
    }
    summary.ariaExpanded = String(expanded);
    summary.title = expanded ? "Minimize" : "Expand application progress";
    summary.onclick = () => void send(expanded ? "collapse" : "expand");
    details.hidden = collapse.hidden = !expanded;
    task.hidden = !action;
    if (action) {
        task.ariaLabel = task.title = action === "pause" ? "Pause autofill" : "Retry autofill";
        task.onclick = () => void send(action);
        symbol.setAttribute("d", action === "pause" ? "M8 5v14M16 5v14" : "M4 10a8 8 0 1 1 1 7M4 4v6h6");
    }
    // Minimize without dropping unsent edits. Hiding the document clears the rows.
    form.hidden = !list;
    if (list) {
        display(view.questions, view.submitting);
    }
    message.hidden = !view.message;
    if (message.textContent !== view.message) {
        message.textContent = view.message;
    }
    if (
        focused instanceof HTMLElement &&
        focused !== document.body &&
        (!focused.isConnected || focused.closest("[hidden]") || focused.matches(":disabled"))
    ) {
        summary.focus();
    }
});
