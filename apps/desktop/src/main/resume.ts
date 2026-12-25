/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Resume
 */

import { createHash } from "node:crypto";
import { app, type BrowserWindow, dialog } from "electron";
import { writeFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";
import { join } from "node:path";
import type { ResumeDocument, ResumeFormat, ResumeOutput } from "@get-hired/career-profile/resume";
import { compose } from "@get-hired/career-profile/resume";
import type { Renderer } from "./application/work.ts";
import { escape, usage, lines, type Line, type Sheet } from "@get-hired/career-profile/layout";
import { letter, typesetLetter, project, typeset, TypesetError } from "./tex/engine.ts";

function engine() {
    const dist = process.env.GET_HIRED_DEV_URL ? join(__dirname, "..") : __dirname;
    return {
        root: join(app.isPackaged ? process.resourcesPath : dist, "tex"),
        packaged: app.isPackaged,
        cache: join(app.getPath("userData"), "tex-cache"),
    };
}

// Serialize native jobs to bound memory use and protect first-run format creation.
let queue = Promise.resolve();
function enqueue<T>(task: () => Promise<T>) {
    const next = queue.then(task);
    queue = next.then(
        () => {},
        () => {},
    );
    return next;
}

export function renderLetter(text: string, name: string) {
    return enqueue(() => letter(engine(), text, name));
}

export async function saveLetter(parent: BrowserWindow, text: string, name: string, check: () => void) {
    const bytes = await renderLetter(text, name);
    check();
    const save = await dialog.showSaveDialog(parent, {
        defaultPath: "Cover Letter.pdf",
        filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (save.canceled || !save.filePath) {
        return false;
    }
    check();
    if (!save.filePath.toLowerCase().endsWith(".pdf")) {
        throw new TypesetError("Use a .pdf filename.");
    }
    await writeFile(save.filePath, bytes);
    return true;
}

export function documentRenderer(parent: BrowserWindow): Renderer {
    return (profile, details) => ({
        async resume(selection) {
            const result = await renderResume(parent, compose(selection, profile, details), selection.name, "preview");
            const pages = "plan" in result ? usage(result.plan, selection.pages).pages : [];
            const heights = "plan" in result ? result.plan.highlights.map((item) => Math.round(item.height)) : [];
            return { pages, heights, error: "error" in result ? result.error : undefined };
        },
        async letter(text) {
            const name = details.fullName || [details.firstName, details.lastName].filter(Boolean).join(" ");
            try {
                const result = await enqueue(() => typesetLetter(engine(), text, name));
                return {
                    pages: usage(result.plan, 1).pages,
                    error: result.bytes ? undefined : "Shorten the letter to fit one page.",
                };
            } catch (error) {
                if (error instanceof TypesetError) {
                    return { pages: [], error: error.message };
                }
                throw error;
            }
        },
    });
}

const previews = new WeakMap<BrowserWindow, Map<string, ReturnType<typeof typeset>>>();

export async function renderResume(
    parent: BrowserWindow,
    data: ResumeDocument,
    name: string,
    format: ResumeFormat,
): Promise<ResumeOutput> {
    if (!data.entries.length && !data.skills.size) {
        return { error: "Select experience, education or skills first." };
    }
    const cache = previews.get(parent) ?? new Map<string, ReturnType<typeof typeset>>();
    const rows = lines(data);
    const key = createHash("sha256")
        .update(JSON.stringify([data.design, data.pages, rows]))
        .digest("hex");
    let task = cache.get(key);
    if (!task) {
        task = enqueue(() => typeset(engine(), rows, data));
        if (cache.size >= 12) {
            cache.delete(cache.keys().next().value!);
        }
        cache.set(key, task);
        previews.set(parent, cache);
    }
    try {
        const result = await task;
        if (!result.bytes) {
            return { error: result.error, plan: result.plan };
        }
        const { plan, tex, bytes } = result;
        if (format === "preview") {
            return { bytes: bytes.slice(), plan };
        }
        let output;
        if (format === "docx") {
            output = word(plan.pages, plan.sheet);
        } else if (format === "tex") {
            output = strToU8(tex);
        } else if (format === "zip") {
            output = await project(engine(), result);
        } else {
            output = bytes;
        }
        const save = await dialog.showSaveDialog(parent, {
            defaultPath: name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 100) + "." + format,
            filters: [{ name: format.toUpperCase(), extensions: [format] }],
        });
        if (save.canceled || !save.filePath) {
            return { cancelled: true };
        }
        if (!save.filePath.toLowerCase().endsWith("." + format)) {
            return { error: "Check the file extension." };
        }
        await writeFile(save.filePath, output);
        return { saved: true };
    } catch (error) {
        cache.delete(key);
        return {
            error:
                error instanceof TypesetError
                    ? error.message
                    : "Could not compile or save. Check the selection and local file permissions.",
        };
    }
}

// Editable paragraphs and right-aligned tab stops keep dates in the text flow.
function word(pages: Line[][], page: Sheet) {
    const { design, modern, compact, gap, headerGap, accent } = page;
    const width = Math.round(page.width * 15);
    const height = Math.round(page.height * 15);
    const margin = Math.round(page.inset * 15);
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const links: string[] = [];
    function paragraph(line: Line, pageBreak: boolean) {
        const style = line.style;
        const center = !modern && ["name", "contact", "headline"].includes(style);
        const heading = style === "section";
        const small = ["contact", "headline", "sub"].includes(style);
        const getTypeSize = () => {
            if (style === "name") {
                return page.nameSize;
            }
            if (heading) {
                return page.headingSize;
            }
            if (small) {
                return Math.max(9, design.size - 0.5);
            }
            return design.size;
        };
        const size = 2 * getTypeSize();
        const bold = ["name", "section", "title"].includes(style);
        const getSpacing = () => {
            if (heading) {
                return 100 * headerGap;
            }
            if (style === "title") {
                return 68 * headerGap;
            }
            if (style === "sub") {
                return 0;
            }
            return 14 * gap;
        };
        const before = Math.round(getSpacing());
        const border = `<w:pBdr><w:bottom w:val="single" w:sz="${modern ? 9 : 5}" w:space="1" w:color="${accent}"/></w:pBdr>`;
        const italic = !modern && (style === "headline" || (!compact && style === "sub"));
        const text = (value: string, strong: boolean) => {
            const getCapitalization = () => {
                if (heading && compact) {
                    return "<w:caps/>";
                }
                if (!modern && (heading || style === "name")) {
                    return "<w:smallCaps/>";
                }
                return "";
            };
            return `<w:r><w:rPr><w:rFonts w:ascii="${design.font}" w:hAnsi="${design.font}"/>
            ${strong ? "<w:b/>" : ""}${italic ? "<w:i/>" : ""}${getCapitalization()}
            <w:color w:val="${heading || (modern && style === "headline") ? accent : "151B23"}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escape(value)}</w:t></w:r>`;
        };
        let left =
            (line.label ? text(line.label + ": ", true) : "") +
            text((style === "bullet" ? "•   " : "") + line.text, bold);
        if (line.link) {
            const id = links.push(line.link);
            left = `<w:hyperlink r:id="h${id}">${left}</w:hyperlink>`;
        }
        return `<w:p><w:pPr>${line.keep ? "<w:keepNext/>" : ""}<w:keepLines/>${pageBreak ? "<w:pageBreakBefore/>" : ""}
            ${heading ? border : ""}<w:tabs><w:tab w:val="right" w:pos="${width - margin * 2 - 12}"/></w:tabs>
            <w:spacing w:before="${before}" w:after="${Math.round(12 * gap)}" w:line="${Math.round(size * (page.leading - 0.04) * 10)}" w:lineRule="exact"/>
            ${style === "bullet" ? '<w:ind w:left="270" w:hanging="200"/>' : ""}
            ${center ? '<w:jc w:val="center"/>' : ""}</w:pPr>
            ${left}
            ${line.right ? "<w:r><w:tab/></w:r>" + text(line.right, false) : ""}</w:p>`;
    }
    const body = pages
        .map((pageLines, n) => pageLines.map((line, i) => paragraph(line, n > 0 && i === 0)).join(""))
        .join("");
    const document = `<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}
        <w:sectPr><w:pgSz w:w="${width}" w:h="${height}"/><w:pgMar w:top="${margin}" w:bottom="${margin}" w:left="${margin}" w:right="${margin}"
        w:header="300" w:footer="300" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    return zipSync({
        "[Content_Types].xml": strToU8(
            xml +
                `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
            <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
        ),
        "_rels/.rels": strToU8(
            xml +
                `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
        ),
        "word/_rels/document.xml.rels": strToU8(
            xml +
                `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            ${links.map((url, i) => `<Relationship Id="h${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escape(url)}" TargetMode="External"/>`).join("")}</Relationships>`,
        ),
        "word/document.xml": strToU8(xml + document),
    });
}
