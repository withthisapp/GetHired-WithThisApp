/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Local
 * @description Draft
 */

import type { Contact } from "../model.ts";
import { draftSchema, type ResumeDraft } from "../import.ts";

export function createDraft(file: string) {
    const draft: ResumeDraft = {
        id: crypto.randomUUID(),
        file,
        skipped: 0,
        contacts: [],
        experiences: [],
        skills: [],
    };
    const schema = draftSchema.shape;
    function contact(field: Contact, value: string | undefined, page: number) {
        if (!value || draft.contacts.some((c) => c.field === field)) {
            return;
        }
        const parsed = schema.contacts.element.safeParse({ field, value, page });
        if (parsed.success) {
            draft.contacts.push(parsed.data);
        } else {
            draft.skipped++;
        }
    }

    function skill(name: string, type: "skill" | "technology", page: number, category?: string) {
        const item = schema.skills.element.safeParse({ tag: { name, type }, page, ...(category && { category }) });
        if (item.success && draft.skills.length < 80) {
            draft.skills.push(item.data);
        } else {
            draft.skipped++;
        }
    }
    return { draft, contact, skill };
}

export type DraftTarget = ReturnType<typeof createDraft>;
