/**
 * @author GetHired Contributers
 * @package Career Storage
 * @namespace Root
 * @description Answers
 */

import { answerChange, answerText, questionKey, type SavedAnswer } from "@get-hired/career-profile/answers";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export function answerStore(db: DatabaseSync) {
    function rememberAnswer(question: string, value: string, review: boolean, jobId?: string) {
        const normalized = questionKey(question);
        if (!normalized || question.length > 500) throw new Error("Invalid question");
        db.prepare(`INSERT INTO application_answers VALUES (?,?,?,?,?,?,?)
            ON CONFLICT DO UPDATE SET answer=excluded.answer, updated=excluded.updated`)
            .run(randomUUID(), question.trim(), normalized, answerText.parse(value), Number(review), jobId ?? null, Date.now());
    }

    function answers(change?: unknown): SavedAnswer[] {
        if (change !== undefined) {
            const input = answerChange.parse(change);
            const result = input.action === "remove" ?
                db.prepare("DELETE FROM application_answers WHERE id=?").run(input.id) :
                db.prepare("UPDATE application_answers SET answer=?,updated=? WHERE id=?").run(input.answer, Date.now(), input.id);
            if (!result.changes) throw new Error("Answer no longer exists");
        }
        return db.prepare(`SELECT a.*, j.title, j.employer, j.host FROM application_answers a
            LEFT JOIN jobs j ON j.id=a.job_id ORDER BY a.updated DESC, a.rowid DESC`).all().map(row => ({
            id: String(row.id), question: String(row.question), answer: String(row.answer), review: !!row.review,
            jobId: row.job_id ? String(row.job_id) : undefined,
            job: row.job_id ? [row.title, row.employer || row.host].join(" · ") : undefined,
        }));
    }

    return { answers, rememberAnswer };
}
