/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Tracker
 * @description Snapshots
 */

import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { privacy, type RecordedAnswer, type Report } from "@get-hired/career-application";
import type { Transaction } from "../transaction.ts";
import { readAnswers, type records } from "./records.ts";

export function snapshots(
    db: DatabaseSync,
    transaction: Transaction,
    { detail, event }: Pick<ReturnType<typeof records>, "detail" | "event">,
) {
    function saveReport(id: string, report: Report) {
        db.prepare(
            `UPDATE application_snapshots SET report=? WHERE record=? AND record IN
        (SELECT id FROM application_records WHERE applied IS NULL AND status IN ('Saved','Applying'))`,
        ).run(JSON.stringify(report), id);
    }

    function answer(id: string, change: RecordedAnswer) {
        if (privacy({ label: change.question }) || !change.question.trim() || change.question.length > 500) {
            return;
        }
        const row = db
            .prepare(
                `SELECT answers FROM application_snapshots JOIN application_records ON id=record
        WHERE record=? AND status='Applying' AND applied IS NULL`,
            )
            .get(id);
        if (!row) {
            return;
        }
        const answers = readAnswers(row.answers);
        if (!answers) {
            return;
        }
        const previous = answers.find((a) => a.question === change.question);
        if (previous) {
            Object.assign(previous, change);
        } else if (answers.length < 100) {
            answers.push(change);
        }
        db.prepare("UPDATE application_snapshots SET answers=? WHERE record=?").run(JSON.stringify(answers), id);
    }

    function attach(id: string, bytes: Uint8Array, name: string, signature?: string) {
        return transaction("BEGIN IMMEDIATE", () => {
            const item = detail(id);
            if (item.applied && item.hasPDF) {
                throw new Error("This application has a frozen PDF");
            }
            const key = createHash("sha256")
                .update(signature ?? bytes)
                .digest("hex")
                .slice(0, 10);
            db.prepare("UPDATE application_snapshots SET pdf=? WHERE record=?").run(bytes, id);
            db.prepare("UPDATE application_records SET resume=? WHERE id=?").run(name.slice(0, 120) + " · " + key, id);
            event(id, signature ? "Resume attached by autofill" : "PDF added manually");
            return { item: detail(id) };
        });
    }

    return { attach, answer, saveReport };
}
