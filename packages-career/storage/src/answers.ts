/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Answers
 */

import {
    answerChange,
    answerText,
    defaultLifetime,
    memoryVersion,
    questionKey,
    type Lifetime,
    type SavedAnswer,
} from "@get-hired/career-profile/answers";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { Transaction } from "./transaction.ts";

export function answerStore(db: DatabaseSync, transaction: Transaction) {
    function rememberAnswer(
        question: string,
        value: string,
        review: boolean,
        jobId?: string,
        options: {
            company?: string | undefined;
            condition?: string;
            lifetime?: Lifetime | undefined;
            learn?: boolean;
            expected?: string;
        } = {},
    ) {
        const normalized = questionKey(question);
        if (!normalized || question.length > 500) {
            throw new Error("Invalid question");
        }
        const company = options.company ?? "",
            context = options.condition ?? "";
        if ((company && (review || jobId || company.length > 300)) || context.length > 900) {
            throw new Error("Invalid answer scope");
        }
        const answer = answerText.parse(value);
        const old = db
            .prepare(
                `SELECT id, updated, answer, proposed FROM application_answers
            WHERE normalized=? AND review=? AND job_id IS ? AND company=? AND context=?`,
            )
            .get(normalized, Number(review), jobId ?? null, company, context);
        const now = Math.max(Date.now(), Number(old?.updated ?? 0) + 1);
        if (options.learn && old) {
            if (old.answer === answer || old.proposed === answer) {
                return "unchanged";
            }
            db.prepare("UPDATE application_answers SET proposed=?, updated=? WHERE id=?").run(
                answer,
                now,
                String(old.id),
            );
            return "conflict";
        }
        if (
            options.expected !== undefined &&
            options.expected !==
                (old
                    ? memoryVersion({
                          id: String(old.id),
                          updated: Number(old.updated),
                      })
                    : "")
        ) {
            throw new Error("Saved answer changed");
        }
        db.prepare(
            `INSERT INTO application_answers
            (id,question,normalized,answer,review,job_id,updated,company,context,lifetime) VALUES (?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT DO UPDATE SET answer=excluded.answer, updated=excluded.updated, proposed=NULL, lifetime=excluded.lifetime`,
        ).run(
            randomUUID(),
            question.trim(),
            normalized,
            answer,
            Number(review),
            jobId ?? null,
            now,
            company,
            context,
            options.lifetime ?? defaultLifetime(question),
        );
        return "saved";
    }

    function answers(change?: unknown): SavedAnswer[] {
        if (change !== undefined) {
            const input = answerChange.parse(change);
            if (input.action === "renew") {
                transaction("BEGIN IMMEDIATE", () => {
                    const renew = db.prepare(
                        "UPDATE application_answers SET lifetime=?,updated=max(updated+1,?) WHERE id=? AND updated=? AND proposed IS NULL",
                    );
                    for (const item of input.items) {
                        if (!renew.run(input.lifetime, Date.now(), item.id, item.updated).changes) {
                            throw new Error("Review changed answers first");
                        }
                    }
                });
                return answers();
            }
            let result;
            if (input.action === "remove") {
                result = db.prepare("DELETE FROM application_answers WHERE id=?").run(input.id);
            } else if (input.action === "resolve") {
                result = db
                    .prepare(
                        `UPDATE application_answers SET answer=CASE WHEN ? THEN proposed ELSE answer END,
                        proposed=NULL, updated=max(updated+1,?) WHERE id=? AND updated=? AND proposed IS NOT NULL`,
                    )
                    .run(Number(input.accept), Date.now(), input.id, input.updated);
            } else {
                result = db
                    .prepare(
                        `UPDATE application_answers SET answer=?,updated=max(updated+1,?),proposed=NULL,
                        lifetime=coalesce(?,lifetime) WHERE id=?`,
                    )
                    .run(input.answer, Date.now(), input.lifetime ?? null, input.id);
            }
            if (!result.changes) {
                throw new Error("Answer no longer exists");
            }
        }
        return db
            .prepare(
                `SELECT a.*, j.title, j.employer, j.host FROM application_answers a
            LEFT JOIN jobs j ON j.id=a.job_id ORDER BY a.updated DESC, a.rowid DESC`,
            )
            .all()
            .map((row) => ({
                id: String(row.id),
                question: String(row.question),
                answer: String(row.answer),
                review: !!row.review,
                updated: Number(row.updated),
                lifetime: (row.lifetime as Lifetime | undefined) ?? defaultLifetime(String(row.question)),
                company: String(row.company) || undefined,
                condition: String(row.context) || undefined,
                proposed: row.proposed ? String(row.proposed) : undefined,
                jobId: row.job_id ? String(row.job_id) : undefined,
                job: row.job_id ? [row.title, row.employer || row.host].join(" · ") : undefined,
            }));
    }

    return { answers, rememberAnswer };
}
