/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Imports
 */

import { randomUUID } from "node:crypto";
import {
    applyReview,
    decisionSchema,
    draftSchema,
    reviewSources,
    type ResumeDraft,
    type ReviewResult,
    type SourceDraft,
} from "@get-hired/career-profile/import";
import { isDeepStrictEqual } from "node:util";
import type { DatabaseSync } from "node:sqlite";
import { readProfile, writeChanges } from "./records.ts";
import type { Transaction } from "./transaction.ts";
import type { profileStore } from "./profile.ts";

export function importStore(
    db: DatabaseSync,
    transaction: Transaction,
    { readDetails, saveDetails }: ReturnType<typeof profileStore>,
) {
    function pending() {
        const row = db.prepare("SELECT draft FROM resume_review WHERE id = 1").get();
        return row
            ? {
                  draft: draftSchema.parse(JSON.parse(String(row.draft))),
                  profile: readProfile(db),
                  details: readDetails(),
              }
            : null;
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
            if ((current?.id ?? null) !== previous || !drafts.length) {
                throw new Error("Review changed");
            }
            const [first, ...additional] = [...(current ? reviewSources(current) : []), ...drafts];
            // Rotate the ID so a selection from a previous review cannot approve the merged rows.
            const draft = draftSchema.parse({
                ...first,
                id: randomUUID(),
                additional,
                omitted: [...(current?.omitted ?? []), ...omitted].slice(-64),
            });
            db.prepare(
                "INSERT INTO resume_review VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET draft = excluded.draft",
            ).run(JSON.stringify(draft));
            return pending();
        });
    }

    function discardImport(id: unknown) {
        return (
            typeof id === "string" &&
            db.prepare("DELETE FROM resume_review WHERE json_extract(draft, '$.id') = ?").run(id).changes === 1
        );
    }

    function confirmImport(input: unknown) {
        const parsed = decisionSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, reason: "conflict" } as const;
        }
        const { id, revision, details, selected } = parsed.data;
        return transaction<ReviewResult & { fingerprints?: string[] }>("BEGIN IMMEDIATE", () => {
            const review = pending();
            if (
                !review ||
                review.draft.id !== id ||
                review.profile.revision !== revision ||
                !isDeepStrictEqual(details, review.details)
            ) {
                return { ok: false, reason: "conflict" };
            }
            const next = applyReview(review, selected, parsed.data.starred);
            if (next.profile.revision !== revision) {
                writeChanges(db, review.profile, next.profile);
            }
            if (!isDeepStrictEqual(details, next.details)) {
                saveDetails(next.details);
            }
            discardImport(id);
            return { ok: true, ...next };
        });
    }

    return {
        pendingImport: () => transaction("BEGIN", pending),
        stageImport,
        mergeImport,
        discardImport,
        confirmImport,
    };
}
