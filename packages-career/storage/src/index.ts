/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Root
 * @description Index
 */

import { applyChange, detailsSchema, DuplicateTag, updateSchema, type CareerResult } from "@get-hired/career-profile";
import { applyReview, decisionSchema, draftSchema, reviewSources, type ResumeDraft, type ReviewResult, type SourceDraft } from "@get-hired/career-profile/import";
import { isDeepStrictEqual } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { readProfile, readRevision, writeChanges } from "./records.ts";
import { initialize } from "./schema.ts";

export function openCareerStore(file: string) {
    const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
    function transaction<T>(begin: "BEGIN" | "BEGIN IMMEDIATE", work: () => T) {
        db.exec(begin);
        try {
            const result = work();
            db.exec("COMMIT");
            return result;
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    }
    try {
        transaction("BEGIN IMMEDIATE", () => initialize(db));
    } catch (error) {
        db.close();
        throw error;
    }

    function update(input: unknown): CareerResult {
        const request = updateSchema.safeParse(input);
        if (!request.success) return { ok: false, reason: "invalid" };
        const { revision, change } = request.data;
        // Lock before reading the revision so a stale review cannot overwrite another writer.
        return transaction<CareerResult>("BEGIN IMMEDIATE", () => {
            const current = readProfile(db);
            if (current.revision !== revision) return { ok: false, reason: "conflict" };
            let profile;
            try {
                profile = applyChange(current, change);
            } catch (error) {
                return { ok: false, reason: error instanceof DuplicateTag ? "duplicateTag" : "invalid" };
            }
            writeChanges(db, current, profile);
            return { ok: true, profile };
        });
    }

    function saveDetails(input: unknown) {
        const details = detailsSchema.parse(input);
        db.prepare("INSERT INTO contact_details VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data")
            .run(JSON.stringify(details));
    }

    function readDetails(legacy?: unknown) {
        // An interrupted import must never replace newer edits, even a deliberate clear.
        if (legacy !== undefined) {
            db.prepare("INSERT INTO contact_details VALUES (1, ?) ON CONFLICT(id) DO NOTHING")
                .run(JSON.stringify(detailsSchema.parse(legacy)));
        }
        const row = db.prepare("SELECT data FROM contact_details WHERE id = 1").get();
        return row ? detailsSchema.parse(JSON.parse(String(row.data))) : {};
    }

    function pending() {
        const row = db.prepare("SELECT draft FROM resume_review WHERE id = 1").get();
        return row ? { draft: draftSchema.parse(JSON.parse(String(row.draft))), profile: readProfile(db), details: readDetails() } : null;
    }

    function stageImport(draft: ResumeDraft) {
        return transaction("BEGIN IMMEDIATE", () => {
            db.prepare("INSERT INTO resume_review VALUES (1, ?)").run(JSON.stringify(draftSchema.parse(draft)));
            return pending();
        });
    }

    function mergeImport(previous: string | null, drafts: SourceDraft[], omitted: string[]) {
        return transaction("BEGIN IMMEDIATE", () => {
            const current = pending()?.draft;
            if ((current?.id ?? null) !== previous || !drafts.length) throw new Error("Review changed");
            const [first, ...additional] = [...(current ? reviewSources(current) : []), ...drafts];
            // Rotate the ID so a selection from a previous review cannot approve the merged rows.
            const draft = draftSchema.parse({ ...first, id: crypto.randomUUID(), additional,
                omitted: [...(current?.omitted ?? []), ...omitted].slice(-64) });
            db.prepare("INSERT INTO resume_review VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET draft = excluded.draft")
                .run(JSON.stringify(draft));
            return pending();
        });
    }

    function discardImport(id: unknown) {
        return typeof id === "string" && db.prepare("DELETE FROM resume_review WHERE json_extract(draft, '$.id') = ?")
            .run(id).changes === 1;
    }

    function confirmImport(input: unknown) {
        const parsed = decisionSchema.safeParse(input);
        if (!parsed.success) return { ok: false, reason: "conflict" } as const;
        const { id, revision, details, selected } = parsed.data;
        return transaction<ReviewResult & { fingerprints?: string[] }>("BEGIN IMMEDIATE", () => {
            const review = pending();
            if (!review || review.draft.id !== id || review.profile.revision !== revision ||
                !isDeepStrictEqual(details, review.details)) return { ok: false, reason: "conflict" };
            const next = applyReview(review, selected);
            if (next.profile.revision !== revision) writeChanges(db, review.profile, next.profile);
            if (!isDeepStrictEqual(details, next.details)) saveDetails(next.details);
            discardImport(id);
            return { ok: true, ...next };
        });
    }

    return { pendingImport: () => transaction("BEGIN", pending), stageImport, mergeImport, discardImport, confirmImport,
        readDetails, saveDetails, revision: () => readRevision(db),
        read: () => transaction("BEGIN", () => readProfile(db)), update, close: () => db.close() };
}
