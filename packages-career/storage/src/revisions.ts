/**
 * @author GetHired Contributors
 * @package Career Storage
 * @namespace Root
 * @description Revisions
 */

import type { DatabaseSync } from "node:sqlite";
import type { CareerProfile } from "@get-hired/career-profile";
import type { ResumeVersion } from "@get-hired/career-profile/resume";
import {
    letterSchema,
    type DocumentKind,
    type Letter,
    type DocumentRevision,
    type Source,
} from "@get-hired/career-application";
import { versionSchema } from "@get-hired/career-profile/resume";
import { createHash } from "node:crypto";

export function digest(value: unknown) {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Fingerprint only the records this document used, ignoring profile ordering, stars and private notes.
export function evidenceKey(p: CareerProfile, selection: ResumeVersion | undefined, sources: Pick<Source, "id">[]) {
    const facts = Array.from(
        new Set([
            ...(selection?.highlights ?? []),
            ...(selection?.rewrites ?? []).flatMap((e) => e.supporting?.map((s) => s.id) ?? []),
            ...sources.map((s) => s.id),
        ]),
    );
    const owners = new Set(selection?.entries);
    const claims = facts.map((id) => {
        const f = p.facts.find((x) => x.id === id);
        if (f) {
            owners.add(f.experienceId);
        }
        return f && [f.id, f.status, f.confirmedAt, f.statement, f.experienceId];
    });
    return digest([
        claims,
        Array.from(owners, (id) => p.experiences.find((e) => e.id === id)),
        selection?.skills.map((id) => p.tags.find((t) => t.id === id)?.name),
    ]);
}

export function revisions(db: DatabaseSync) {
    function head(id: string) {
        return db
            .prepare(
                "SELECT r.*,d.current,d.kind FROM documents d JOIN document_revisions r ON r.document=d.id AND d.head=r.version WHERE d.id=?",
            )
            .get(id);
    }
    function append(
        document: string,
        expected: number,
        kind: DocumentKind,
        payload: ResumeVersion | Letter,
        body: string,
        dependencies: object,
        author: "sol" | "user",
        job?: string,
        learn = false,
    ) {
        const old = head(document);
        if ((old?.version ?? 0) !== expected || (old && old.kind !== kind)) {
            throw new Error("Document changed.");
        }
        const id = kind === "letter" ? payload.id : crypto.randomUUID();
        if (!old) {
            db.prepare("INSERT INTO documents(id,kind,job,head) VALUES(?,?,?,?)").run(
                document,
                kind,
                kind === "letter" ? job! : null,
                1,
            );
        } else {
            db.prepare("UPDATE documents SET head=?,current=1 WHERE id=?").run(expected + 1, document);
        }
        db.prepare("INSERT INTO document_revisions VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(
            id,
            document,
            expected + 1,
            old?.id ?? null,
            author,
            Date.now(),
            JSON.stringify(payload),
            body,
            JSON.stringify(dependencies),
            Number(learn && !!old && old.body !== body),
            job ?? null,
        );
    }
    function resume(id: string) {
        const row = head(id);
        if (row?.kind !== "resume") {
            throw new Error("Unknown resume");
        }
        return versionSchema.parse(JSON.parse(String(row.payload)));
    }
    function letter(job: string) {
        const row = head(job);
        if (row?.current && row.kind === "letter") {
            return letterSchema.parse(JSON.parse(String(row.payload)));
        }
        return undefined;
    }
    function saveLetter(
        job: string,
        expected: string | undefined,
        draft: Letter,
        p: CareerProfile,
        selection: ResumeVersion,
        memories: string[],
        learn = false,
    ) {
        const old = head(job);
        if (letter(job)?.id !== expected) {
            throw new Error("Letter changed.");
        }
        const payload = letterSchema.parse(draft);
        const previous = old && JSON.parse(String(old.dependencies));
        const citations = payload.passages.flatMap((x) => x.sources.map(({ id }) => ({ id })));
        const dependencies = {
            citations,
            resume: selection.id,
            version: selection.version,
            memories,
            evidence: evidenceKey(p, undefined, citations),
        };
        append(
            job,
            Number(old?.version ?? 0),
            "letter",
            payload,
            payload.text,
            payload.edited && previous ? previous : dependencies,
            payload.edited ? "user" : "sol",
            job,
            learn,
        );
    }
    function history(id: string): DocumentRevision[] {
        return db
            .prepare(
                "SELECT r.id,version,parent,created,body,author,kind FROM document_revisions r JOIN documents d ON d.id=r.document WHERE document=? ORDER BY version DESC",
            )
            .all(id)
            .map((row) => ({
                id: String(row.id),
                kind: row.kind as DocumentKind,
                version: Number(row.version),
                parent: row.parent ? String(row.parent) : undefined,
                author: row.author as DocumentRevision["author"],
                text: String(row.body),
                created: Number(row.created),
            }));
    }
    return { append, head, resume, letter, saveLetter, history };
}

export function reconcile(db: DatabaseSync, before: CareerProfile, after: CareerProfile) {
    const docs = revisions(db);
    for (const row of db.prepare("SELECT id,resume_id,data FROM applications WHERE revision=?").all(before.revision)) {
        const job = String(row.id);
        const selection = docs.resume(String(row.resume_id));
        const sources: Source[] = JSON.parse(String(row.data)).report.requirements.flatMap(
            (r: { sources: Source[] }) => r.sources,
        );
        const resume = docs.head(selection.id)!;
        const dependencies = JSON.parse(String(resume.dependencies));
        // An empty match is a conclusion about the whole candidate pool.
        const noMatch = resume.author === "sol" && !selection.highlights.length;
        if (noMatch || dependencies.evidence !== evidenceKey(after, selection, sources)) {
            db.prepare("UPDATE documents SET current=0 WHERE job=?").run(job);
            continue;
        }
        const letter = docs.head(job);
        if (letter?.current) {
            const { evidence, citations } = JSON.parse(String(letter.dependencies));
            if (evidence !== evidenceKey(after, undefined, citations)) {
                db.prepare("UPDATE documents SET current=0 WHERE job=?").run(job);
            }
        }
        db.prepare("UPDATE applications SET revision=?,data=json_set(data,'$.answers',json('[]')) WHERE id=?").run(
            after.revision,
            job,
        );
    }
}
