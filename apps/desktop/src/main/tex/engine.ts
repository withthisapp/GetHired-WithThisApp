/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Tex
 * @description Engine
 */

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { strToU8, zipSync } from "fflate";
import { layout, type Line } from "@get-hired/career-profile/layout";
import { classic, type ResumeDocument, type Plan } from "@get-hired/career-profile/resume";
import { fonts, source } from "./template.ts";

const run = promisify(execFile);
export type Engine = { root: string; cache: string; packaged: boolean };
export type Document = { plan: Plan; tex: string; bytes: Uint8Array };
export class TypesetError extends Error {}

export async function typeset(engine: Engine, rows: Line[], data: Pick<ResumeDocument, "design" | "pages">) {
    if (!rows.length || rows.length > 300 || JSON.stringify(rows).length > 150000) {
        throw new TypesetError("Reduce the selection before previewing.");
    }
    const dir = await mkdtemp(join(tmpdir(), "get-hired-"));
    const program = join(
        engine.root,
        engine.packaged ? "bin" : process.arch,
        process.platform === "win32" ? "tectonic.exe" : "tectonic",
    );
    // Only generated text and the read-only resource bundle are inputs.
    // Keep diagnostics in this private directory. They can contain contact details.
    // The first invocation may also have to generate the LaTeX format on disk.
    let first = true;
    async function compile(name: string, tex: string) {
        await writeFile(join(dir, name + ".tex"), tex, { mode: 0o600 });
        await run(
            program,
            [
                "--untrusted",
                "--only-cached",
                "--bundle",
                join(engine.root, "bundle"),
                "--reruns",
                "0",
                "--keep-logs",
                name + ".tex",
            ],
            {
                cwd: dir,
                timeout: first ? 60000 : 20000,
                maxBuffer: 1024 * 1024,
                windowsHide: true,
                env: {
                    TECTONIC_CACHE_DIR: engine.cache,
                    SystemRoot: process.env.SystemRoot,
                    TEMP: dir,
                    TMP: dir,
                    TMPDIR: dir,
                },
            },
        );
        first = false;
        const log = await readFile(join(dir, name + ".log"), "utf8");
        if (/Missing character:/.test(log)) {
            throw new TypesetError(
                "A character is missing from the selected font. Check symbols or choose another font.",
            );
        }
        return log;
    }
    try {
        const search = layout(rows, data);
        let step = search.next();
        while (!step.done) {
            const log = await compile("measure", source([rows], step.value, true));
            const heights = Array.from(log.matchAll(/^GHHEIGHT=([\d.]+)pt/gm), (m) => (Number(m[1]) * 96) / 72.27);
            if (heights.length !== rows.length || heights.some((n) => !Number.isFinite(n) || n <= 0)) {
                throw new Error("Measurement failed");
            }
            step = search.next(heights);
        }
        const plan = step.value;
        if (plan.tooTall || plan.pages.length > (data.pages === "auto" ? 2 : data.pages)) {
            return { plan, error: "Reduce content or adjust the layout before export." };
        }
        const tex = source(plan.pages, plan.sheet);
        const log = await compile("resume", tex);
        if (/Overfull \\[hv]box/.test(log)) {
            throw new TypesetError("Text exceeds the printable area. Shorten long links or adjust the layout.");
        }
        const pages = Number(log.match(/Output written on .*?\.xdv \((\d+) page/)?.[1]);
        const bytes = new Uint8Array(await readFile(join(dir, "resume.pdf")));
        if (pages !== plan.pages.length || Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") {
            throw new Error("Invalid PDF");
        }
        return { plan, tex, bytes };
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

export async function typesetLetter(engine: Engine, text: string, name: string) {
    const rows: Line[] = text
        .trim()
        .split(/\n+/)
        .filter((s) => s.trim())
        .map((line) => ({ style: "paragraph", text: line }));
    if (name) {
        rows.unshift({ style: "title", text: name, keep: true });
    }
    return typeset(engine, rows, {
        design: { ...classic, size: 12, density: "Roomy", margin: 0.9 },
        pages: 1,
    });
}

export async function letter(engine: Engine, text: string, name: string) {
    const result = await typesetLetter(engine, text, name);
    if (!result.bytes) {
        throw new TypesetError("Shorten the cover letter to fit one page.");
    }
    return result.bytes;
}

export async function project(engine: Engine, doc: Document) {
    const files: Record<string, Uint8Array> = {
        "resume.tex": strToU8(doc.tex),
        "resume.pdf": doc.bytes,
        "README.txt": strToU8(
            "Compile resume.tex in this folder with Tectonic or XeLaTeX. Keep the included fonts beside it.\n" +
                "Font sources: https://ctan.org/pkg/xcharter and https://www.gust.org.pl/projects/e-foundry/tex-gyre\n",
        ),
    };
    const assets = ["font-notices.txt", ...fonts(doc.plan.sheet.design)];
    if (doc.tex.includes("NotoSansCJKsc")) {
        assets.push("NotoSansCJKsc-Regular.otf", "Noto-LICENSE");
    }
    for (const file of assets) {
        files[file] = await readFile(join(engine.root, "bundle", file));
    }
    return zipSync(files, { level: 1 });
}
