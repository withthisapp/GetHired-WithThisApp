/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Answers
 */

import {
    answerChange,
    answerText,
    factMeaning,
    factSource,
    memoryVersion,
    questionKey,
    type Lifetime,
    type ApplicationFact,
} from "@get-hired/career-profile/answers";
import { authorize } from "@get-hired/career-application";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { Transaction } from "./transaction.ts";

export function answerStore(db: DatabaseSync, transaction: Transaction) {
    function recordFact(
        {
            question,
            answer: value,
            review,
            jobId,
            meaning,
            source,
            company: employer,
            condition,
            lifetime,
        }: Omit<ApplicationFact, "id" | "updated" | "proposed" | "job">,
        expected?: string,
    ) {
        const semantic = factMeaning.parse(meaning);
        const origin = factSource.parse(source);
        if (
            !authorize({
                action: "record_fact",
                source: origin,
                meaning: semantic,
                jobId,
                company: employer,
                condition,
                expected,
            })
        ) {
            throw new Error("Invalid fact origin or scope");
        }
        const normalized = questionKey(question);
        if (!normalized || question.length > 500) {
            throw new Error("Invalid question");
        }
        const company = employer ?? "",
            context = condition ?? "";
        if ((company && (review || jobId || company.length > 300)) || context.length > 900) {
            throw new Error("Invalid answer scope");
        }
        const answer = answerText.parse(value);
        const old = db
            .prepare(
                `SELECT id, updated, answer, proposed FROM agent_memory
            WHERE kind='answer' AND normalized=? AND review=? AND job_id IS ? AND company=? AND context=?`,
            )
            .get(normalized, Number(review), jobId ?? null, company, context);
        const now = Math.max(Date.now(), Number(old?.updated ?? 0) + 1);
        if (origin === "site" && old) {
            if (old.answer === answer || old.proposed === answer) {
                return "unchanged";
            }
            db.prepare("UPDATE agent_memory SET proposed=?, updated=? WHERE kind='answer' AND id=?").run(
                answer,
                now,
                String(old.id),
            );
            return "conflict";
        }
        if (
            expected !== undefined &&
            expected !==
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
            `INSERT INTO agent_memory
            (id,question,normalized,answer,review,job_id,updated,company,context,lifetime,meaning,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT DO UPDATE SET answer=excluded.answer, updated=excluded.updated, proposed=NULL, lifetime=excluded.lifetime, meaning=excluded.meaning,source=excluded.source,question=excluded.question`,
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
            lifetime,
            JSON.stringify(semantic),
            origin,
        );
        return "saved";
    }

    function answers(change?: unknown): ApplicationFact[] {
        if (change !== undefined) {
            const input = answerChange.parse(change);
            if (input.action === "renew") {
                transaction("BEGIN IMMEDIATE", () => {
                    const renew = db.prepare(
                        "UPDATE agent_memory SET lifetime=?,updated=max(updated+1,?) WHERE kind='answer' AND id=? AND updated=? AND proposed IS NULL",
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
                result = db
                    .prepare("DELETE FROM agent_memory WHERE kind='answer' AND id=? AND updated=?")
                    .run(input.id, input.updated);
            } else if (input.action === "resolve") {
                result = db
                    .prepare(
                        `UPDATE agent_memory SET answer=CASE WHEN ? THEN proposed ELSE answer END,
                        source='review', proposed=NULL, updated=max(updated+1,?) WHERE kind='answer' AND id=? AND updated=? AND proposed IS NOT NULL`,
                    )
                    .run(Number(input.accept), Date.now(), input.id, input.updated);
            } else {
                result = db
                    .prepare(
                        `UPDATE agent_memory SET answer=?,updated=max(updated+1,?),proposed=NULL,
                        lifetime=coalesce(?,lifetime), source='review' WHERE kind='answer' AND id=? AND updated=?`,
                    )
                    .run(input.answer, Date.now(), input.lifetime ?? null, input.id, input.updated);
            }
            if (!result.changes) {
                throw new Error("Answer no longer exists");
            }
        }
        return db
            .prepare(
                `SELECT a.*, j.title, j.employer, j.host FROM agent_memory a
            LEFT JOIN jobs j ON j.id=a.job_id WHERE a.kind='answer' ORDER BY a.updated DESC, a.rowid DESC`,
            )
            .all()
            .map((row) => ({
                id: String(row.id),
                question: String(row.question),
                answer: String(row.answer),
                review: !!row.review,
                updated: Number(row.updated),
                lifetime: row.lifetime as Lifetime,
                meaning: factMeaning.parse(JSON.parse(String(row.meaning))),
                source: factSource.parse(row.source),
                company: String(row.company) || undefined,
                condition: String(row.context) || undefined,
                proposed: row.proposed ? String(row.proposed) : undefined,
                jobId: row.job_id ? String(row.job_id) : undefined,
                job: row.job_id ? [row.title, row.employer || row.host].join(" · ") : undefined,
            }));
    }

    return { answers, recordFact };
}
