/**
 * @author GetHired Contributers
 * @package Agent Settings
 * @namespace Root
 * @description Usage
 */

import { DatabaseSync } from "node:sqlite";
import type { UsageEvent, UsageRow } from "./index.ts";

// Standard USD per million tokens, default 30-minute writes. Decisions output is free.
// https://developers.openai.com/api/docs/pricing and /api/docs/guides/decisions
function estimate({ model, endpoint, tokens }: UsageEvent) {
    if (!tokens || tokens.input > 272000) return null;
    const { input, output, cached, written } = tokens;
    const ordinary = input - cached - written;
    if (model === "gpt-6-luna" && endpoint === "decisions") {
        return (ordinary * 0.10 + cached * 0.01 + written * 0.125) / 1e6;
    }
    if (model === "gpt-6.2-sol" && endpoint === "responses") {
        return (ordinary * 2 + cached * 0.10 + written * 2.5 + output * 10) / 1e6;
    }
    return null;
}

export function openUsageStore(file: string) {
    const db = new DatabaseSync(file);
    try {
        const version = db.prepare("PRAGMA user_version").get()!.user_version;
        if (version === 0) db.exec(`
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
        if (version === 0 || version === 1) db.exec(`
            BEGIN IMMEDIATE;
            ALTER TABLE ai_usage ADD COLUMN agent TEXT;
            ALTER TABLE ai_usage ADD COLUMN task_id TEXT;
            PRAGMA user_version = 2;
            COMMIT;
        `);
        else if (version !== 2 && version !== 3) throw new Error("Unsupported operations database version");
        if (version !== 3) db.exec(`
            BEGIN IMMEDIATE;
            CREATE TABLE reviewed_documents (fingerprint TEXT PRIMARY KEY) STRICT;
            PRAGMA user_version = 3;
            COMMIT;
        `);
        const insert = db.prepare(`INSERT INTO ai_usage (
            started_at, duration_ms, model, endpoint, feature, outcome, http_status,
            input_tokens, output_tokens, cached_tokens, cache_write_tokens, reasoning_tokens, estimated_usd, agent, task_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const summary = db.prepare(`SELECT model, feature, count(*) AS requests,
            sum(outcome = 'failed') AS failed, sum(outcome = 'cancelled') AS cancelled,
            count(input_tokens) AS measured, sum(input_tokens) AS input, sum(output_tokens) AS output,
            sum(cached_tokens) AS cached, sum(cache_write_tokens) AS written, sum(reasoning_tokens) AS reasoning,
            CASE WHEN count(estimated_usd) = count(input_tokens) THEN sum(estimated_usd) END AS cost
            FROM ai_usage WHERE started_at >= ? GROUP BY model, feature ORDER BY model, feature`);
        return {
            reviewed(hashes: string[]) {
                const lookup = db.prepare("SELECT 1 FROM reviewed_documents WHERE fingerprint = ?");
                return hashes.filter(hash => !!lookup.get(hash));
            },
            remember(hashes: string[]) {
                const save = db.prepare("INSERT OR IGNORE INTO reviewed_documents VALUES (?)");
                for (const hash of hashes) save.run(hash);
            },
            record(event: UsageEvent) {
                const t = event.tokens;
                insert.run(event.started, event.duration, event.model, event.endpoint, event.feature,
                    event.outcome, event.status, t?.input ?? null, t?.output ?? null, t?.cached ?? null,
                    t?.written ?? null, t?.reasoning ?? null, estimate(event), event.agent, event.taskId);
            },
            summary: (since: number) => summary.all(since) as unknown as UsageRow[],
            close: () => db.close(),
        };
    } catch (error) {
        db.close();
        throw error;
    }
}
