/**
 * @author GetHired Contributors
 * @package Agent Settings
 * @namespace Root
 * @description Usage
 */

import { DatabaseSync } from "node:sqlite";
import type { LunaUsage, UsageEvent, UsageRow } from "./index.ts";

// Standard USD per million tokens, default 30-minute writes. Decisions output is free.
// https://developers.openai.com/api/docs/pricing and /api/docs/guides/decisions
function estimate({ model, endpoint, tokens }: UsageEvent) {
    if (!tokens || tokens.input > 272000) {
        return null;
    }
    const { input, output, cached, written } = tokens;
    const ordinary = input - cached - written;
    if (model === "gpt-6-luna" && endpoint === "decisions") {
        return (ordinary * 0.1 + cached * 0.01 + written * 0.125) / 1e6;
    }
    if (model === "gpt-6.2-sol" && endpoint === "responses") {
        return (ordinary * 2 + cached * 0.1 + written * 2.5 + output * 10) / 1e6;
    }
    return null;
}

export function lunaUsage(event: UsageEvent): LunaUsage | undefined {
    if (event.model !== "gpt-6-luna") {
        return;
    }
    return {
        requests: 1,
        measured: event.tokens ? 1 : 0,
        input: event.tokens?.input ?? null,
        cached: event.tokens?.cached ?? null,
        written: event.tokens?.written ?? null,
        cost: estimate(event),
    };
}

export function openUsageStore(file: string) {
    const db = new DatabaseSync(file);
    try {
        const version = db.prepare("PRAGMA user_version").get()!.user_version;
        if (version === 0) {
            db.exec(`
            BEGIN IMMEDIATE;
            CREATE TABLE ai_usage (
                id INTEGER PRIMARY KEY, started_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
                model TEXT NOT NULL, endpoint TEXT NOT NULL, feature TEXT NOT NULL,
                outcome TEXT NOT NULL, http_status INTEGER,
                input_tokens INTEGER, output_tokens INTEGER, cached_tokens INTEGER,
                cache_write_tokens INTEGER, reasoning_tokens INTEGER, estimated_usd REAL
            ) STRICT;
            CREATE INDEX usage_by_time ON ai_usage(started_at);
            PRAGMA user_version = 1;
            COMMIT;
        `);
        }
        if (version === 0 || version === 1) {
            db.exec(`
            BEGIN IMMEDIATE;
            ALTER TABLE ai_usage ADD COLUMN agent TEXT;
            ALTER TABLE ai_usage ADD COLUMN task_id TEXT;
            PRAGMA user_version = 2;
            COMMIT;
        `);
        } else if (version !== 2 && version !== 3 && version !== 4) {
            throw new Error("Unsupported operations database version");
        }
        if (version < 3) {
            db.exec(`
            BEGIN IMMEDIATE;
            CREATE TABLE reviewed_documents (fingerprint TEXT PRIMARY KEY) STRICT;
            PRAGMA user_version = 3;
            COMMIT;
        `);
        }
        if (version < 4) {
            db.exec(`
            BEGIN IMMEDIATE;
            CREATE TABLE task_settings (
                id INTEGER PRIMARY KEY CHECK(id=1), concurrency INTEGER NOT NULL CHECK(concurrency BETWEEN 1 AND 8),
                paused INTEGER NOT NULL CHECK(paused IN (0,1))
            ) STRICT;
            INSERT INTO task_settings VALUES (1,3,0);
            CREATE TABLE task_history (
                id TEXT PRIMARY KEY, label TEXT NOT NULL, job_id TEXT, revision INTEGER, requests INTEGER NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('queued','running','failed','completed','cancelled','interrupted'))
            ) STRICT;
            PRAGMA user_version = 4;
            COMMIT;
        `);
        }
        const insert = db.prepare(`INSERT INTO ai_usage (
            started_at, duration_ms, model, endpoint, feature, outcome, http_status,
            input_tokens, output_tokens, cached_tokens, cache_write_tokens, reasoning_tokens, estimated_usd, agent, task_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const summary = db.prepare(`SELECT model, feature, count(*) AS requests, sum(duration_ms) AS duration,
            sum(outcome = 'failed') AS failed, sum(outcome = 'cancelled') AS cancelled,
            count(input_tokens) AS measured, sum(input_tokens) AS input, sum(output_tokens) AS output,
            sum(cached_tokens) AS cached, sum(cache_write_tokens) AS written, sum(reasoning_tokens) AS reasoning,
            CASE WHEN count(estimated_usd) = count(input_tokens) THEN sum(estimated_usd) END AS cost
            FROM ai_usage WHERE started_at >= ? GROUP BY model, feature ORDER BY model, feature`);
        return {
            recoverTasks() {
                db.exec("UPDATE task_history SET status='interrupted' WHERE status IN ('queued','running')");
                const settings = db.prepare("SELECT concurrency, paused FROM task_settings").get()!;
                const history = db
                    .prepare("SELECT * FROM task_history ORDER BY rowid DESC LIMIT 50")
                    .all()
                    .map((row) => ({
                        id: String(row.id),
                        label: String(row.label),
                        jobId: row.job_id ? String(row.job_id) : undefined,
                        revision: row.revision === null ? undefined : Number(row.revision),
                        requests: Number(row.requests),
                        status: row.status as "completed" | "failed" | "cancelled" | "interrupted",
                    }));
                return { history, limit: Number(settings.concurrency), paused: settings.paused === 1 };
            },
            configureTasks(limit: number, paused: boolean) {
                db.prepare("UPDATE task_settings SET concurrency=?, paused=?").run(limit, Number(paused));
            },
            saveTask(task: {
                id: string;
                label: string;
                jobId?: string | undefined;
                revision?: number | undefined;
                requests: number;
                status: string;
            }) {
                // Only fixed action names and opaque IDs. Job titles and content stay in career.sqlite.
                db.prepare("INSERT OR REPLACE INTO task_history VALUES (?,?,?,?,?,?)").run(
                    task.id,
                    task.label,
                    task.jobId ?? null,
                    task.revision ?? null,
                    task.requests,
                    task.status,
                );
                if (!["running", "queued"].includes(task.status)) {
                    db.exec(`DELETE FROM task_history WHERE rowid IN
                    (SELECT rowid FROM task_history WHERE status NOT IN ('running','queued') ORDER BY rowid DESC LIMIT -1 OFFSET 50)`);
                }
            },
            reviewed(hashes: string[]) {
                const lookup = db.prepare("SELECT 1 FROM reviewed_documents WHERE fingerprint = ?");
                return hashes.filter((hash) => !!lookup.get(hash));
            },
            remember(hashes: string[]) {
                const save = db.prepare("INSERT OR IGNORE INTO reviewed_documents VALUES (?)");
                for (const hash of hashes) {
                    save.run(hash);
                }
            },
            record(event: UsageEvent) {
                const t = event.tokens;
                insert.run(
                    event.started,
                    event.duration,
                    event.model,
                    event.endpoint,
                    event.feature,
                    event.outcome,
                    event.status,
                    t?.input ?? null,
                    t?.output ?? null,
                    t?.cached ?? null,
                    t?.written ?? null,
                    t?.reasoning ?? null,
                    estimate(event),
                    event.agent,
                    event.taskId,
                );
            },
            summary: (since: number) => summary.all(since) as unknown as UsageRow[],
            close: () => void db.close(),
        };
    } catch (error) {
        db.close();
        throw error;
    }
}
