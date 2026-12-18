/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Local
 */

import { documentSchema, extractedDocumentSchema, draftSchema, structuredFile } from "./import.ts";
import { createDraft } from "./local/draft.ts";
import { readStructured } from "./local/structured.ts";
import { readText } from "./local/text.ts";

// Local import favors explicit labels and conventional resume headings over inferred facts.
export function localDraft(input: unknown, folder = false) {
    const doc = (folder ? extractedDocumentSchema : documentSchema).parse(input);

    const target = createDraft(doc.file);
    const structured = structuredFile.test(doc.file);
    if (structured) {
        readStructured(doc.pages, target);
    } else {
        readText(doc.pages, folder, target);
    }
    const { draft } = target;
    if (!draft.contacts.length && !draft.experiences.length && !draft.skills.length) {
        throw new Error(structured ? "No JSON Resume fields" : "No matching fields");
    }
    return draftSchema.parse(draft);
}
