/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Quick Answers
 */

import type { ApplicationAction, ApplicationQuestion } from "@get-hired/browser-core";
import { contactLimit } from "@get-hired/career-profile";
import { letterField, previewMenu, questionnaireField, type Materials } from "@get-hired/career-application";
import { reviewFields, type ReviewedField } from "./review.ts";
import type { FormProps, Scan } from "./state.ts";

type Form = Pick<FormProps, "answers" | "draft" | "details">;
type Editor = NonNullable<ApplicationQuestion["editor"]>;
type Answers = Extract<ApplicationAction, { action: "fill" }>["answers"];

function editor(item: ReviewedField, { draft, details }: Form, learn: boolean, choices?: string[]): Editor | undefined {
    const { field, policy, saved, prompt, rule, plan } = item;
    if (
        policy.manual ||
        policy.review ||
        field.unverified ||
        field.siteOnly ||
        field.appendable ||
        field.kind === "file" ||
        letterField(field) ||
        questionnaireField(field) ||
        prompt ||
        rule ||
        draft.edits[field.id] !== undefined ||
        Object.hasOwn(draft.remember, field.id) ||
        (typeof policy.mapping === "object" && policy.mapping.confirm)
    ) {
        return;
    }
    let remember: Editor["remember"];
    const contact = policy.contact;
    if (learn && !saved && !field.section && (!field.decision?.scope || field.decision.scope === "shared")) {
        if (contact && !details?.[contact] && policy.memoryScopes.includes(contact)) {
            if (contact === "source") {
                remember = "source";
            } else if (plan.advice.scope === contact) {
                remember = "profile";
            }
        } else if (!contact && plan.advice.scope === "shared" && policy.memoryScopes.includes("shared")) {
            remember = "shared";
        }
    }
    const limit = Math.min(field.limit ?? 5000, contact ? contactLimit : 5000);
    const options = choices ?? field.options.map((o) => o.text);
    if (field.kind === "select" && (!field.custom || options.length)) {
        if (!options.length || options.length > 250 || new Set(options).size !== options.length) {
            return;
        }
        return { type: "select", options, limit, remember };
    }
    const { kind } = field;
    const type =
        kind === "textarea" ||
        kind === "url" ||
        kind === "tel" ||
        kind === "email" ||
        kind === "month" ||
        kind === "date"
            ? kind
            : "text";
    return { type, limit, remember };
}

export function quickAnswers(scan: Scan, form: Form, job: Materials | undefined, choices: Record<string, string[]>) {
    const { draft, answers, details } = form;
    const review = (next: typeof draft) => reviewFields(scan, next, answers.items, job, details).prepared;
    const fields = new Map(review(draft).map((item) => [item.field.id, item]));
    const menuIds: string[] = [];
    if (scan.platform === "Workday") {
        for (const item of fields.values()) {
            const { field } = item;
            if (
                previewMenu(field) &&
                !field.options.length &&
                !Object.hasOwn(choices, field.id) &&
                editor(item, form, !!scan.settings?.learn)
            ) {
                menuIds.push(field.id);
            }
        }
    }
    function question(id: string) {
        const item = fields.get(id);
        if (!item) {
            return;
        }
        const { field } = item;
        const hint = field.section
            ? [field.section + " " + ((field.row ?? 0) + 1), field.group].filter(Boolean).join(" · ")
            : field.group || field.help;
        const control = editor(item, form, !!scan.settings?.learn, choices[id]);
        if (control && menuIds.includes(id)) {
            control.type = "select";
        }
        return { hint, editor: control };
    }

    function prepare(input: Answers, ids: Map<string, string>) {
        // Rebuild the review plan against the current scan. The indicator
        // can request retention but cannot pick a scope or replace a value.
        const edits = { ...draft.edits };
        const remember = { ...draft.remember };
        const selected = new Set<string>();
        for (const answer of input) {
            const id = ids.get(answer.key);
            if (!id || selected.has(id)) {
                return;
            }
            const item = fields.get(id);
            const control = question(id)?.editor;
            const value = answer.value.trim();
            if (
                !item ||
                !control ||
                !value ||
                value.length > control.limit ||
                (control.options && !control.options.includes(value)) ||
                !item.policy.canFill(value) ||
                (answer.remember && !control.remember)
            ) {
                return;
            }
            selected.add(id);
            edits[id] = value;
            const scope = control.remember === "shared" ? "shared" : item.policy.contact;
            remember[id] = answer.remember ? scope : undefined;
        }
        const prepared = review({ ...draft, edits, remember }).filter((item) => selected.has(item.field.id));
        if (!prepared.length || prepared.some(({ plan }) => plan.blocked || plan.save.replace !== undefined)) {
            return;
        }
        return prepared;
    }
    return { question, prepare, menuIds };
}
