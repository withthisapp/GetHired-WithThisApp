/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Resume
 */

import { BrowserWindow, dialog } from "electron";
import { writeFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";
import type { ResumeDocument, ResumeOutput } from "@get-hired/career-profile/resume";

import { escape, layout, lines, markup, type Line, type Sheet } from "@get-hired/career-profile/layout";

export async function renderLetter(text: string, name: string) {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true } });
    try {
        const html = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'">' +
            '<style>body{font:12pt/1.55 Georgia,serif;color:#202938;white-space:pre-wrap;overflow-wrap:anywhere}h1{font:600 18pt system-ui;margin-bottom:2em}</style>' +
            (name ? "<h1>" + escape(name) + "</h1>" : "") + escape(text);
        await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
        return await win.webContents.printToPDF({ pageSize: "Letter", margins: { top: 0.9, bottom: 0.9, left: 1, right: 1 } });
    } finally { win.destroy(); }
}

export async function renderResume(parent: BrowserWindow, data: ResumeDocument, name: string,
    format: "preview" | "pdf" | "docx"): Promise<ResumeOutput> {
    const rows = lines(data);
    if (!rows.length || !data.entries.length && !data.skills.size) return { error: "Select experience, education or skills first." };
    if (rows.length > 300) return { error: "Reduce the selection before previewing." };
    const win = new BrowserWindow({
        show: false, width: 840, height: 1090, webPreferences: {
            sandbox: true, nodeIntegration: false, contextIsolation: true, backgroundThrottling: false,
        }
    });
    try {
        const blank = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{margin:0}</style><style></style><body>`;
        await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(blank));
        const measure = (css: string, html: string) => win.webContents.executeJavaScript(
            `document.querySelector("style:last-of-type").textContent = ${JSON.stringify(css)};
             document.body.innerHTML = ${JSON.stringify(html)};
             Array.from(document.querySelectorAll("article > div"), el => el.getBoundingClientRect().height)`);
        const html = "<article>" + rows.map(row => markup(row, true)).join("") + "</article>";
        const search = layout(rows, data);
        let step = search.next();
        while (!step.done) step = search.next(await measure(step.value.css, html));
        const plan = step.value;
        if (plan.tooTall || plan.pages.length > (data.pages === "auto" ? 2 : data.pages)) return { error: "Reduce content or adjust the layout before export." };
        const { pages, sheet } = plan;
        let bytes: Uint8Array;
        if (format === "docx") bytes = word(pages, sheet);
        else {
            await measure(sheet.css, pages.map(page => "<article>" + page.map(row => markup(row, true)).join("") + "</article>").join(""));
            bytes = await win.webContents.printToPDF({
                preferCSSPageSize: true, printBackground: true, pageSize: data.design.paper,
                margins: { top: 0, bottom: 0, left: 0, right: 0 }
            });
        }
        if (format === "preview") return { bytes: new Uint8Array(bytes) };
        const result = await dialog.showSaveDialog(parent, {
            defaultPath: name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 100) + "." + format,
            filters: [{ name: format.toUpperCase(), extensions: [format] }]
        });
        if (result.canceled || !result.filePath) return { cancelled: true };
        if (!result.filePath.toLowerCase().endsWith("." + format)) return { error: "Check the file extension." };
        await writeFile(result.filePath, bytes);
        return { saved: true };
    } finally { win.destroy(); }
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
        const size = 2 * (style === "name" ? page.nameSize : heading ? page.headingSize :
            small ? Math.max(9, design.size - 0.5) : design.size);
        const bold = ["name", "section", "title"].includes(style);
        const before = Math.round(heading ? 100 * headerGap : style === "title" ? 68 * headerGap : style === "sub" ? 0 : 14 * gap);
        const border = `<w:pBdr><w:bottom w:val="single" w:sz="${modern ? 9 : 5}" w:space="1" w:color="${accent}"/></w:pBdr>`;
        const italic = !modern && (style === "headline" || (!compact && style === "sub"));
        const text = (value: string, strong: boolean) => `<w:r><w:rPr><w:rFonts w:ascii="${design.font}" w:hAnsi="${design.font}"/>
            ${strong ? "<w:b/>" : ""}${italic ? "<w:i/>" : ""}${heading && compact ? "<w:caps/>" :
                !modern && (heading || style === "name") ? "<w:smallCaps/>" : ""}
            <w:color w:val="${heading || (modern && style === "headline") ? accent : "151B23"}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escape(value)}</w:t></w:r>`;
        let left = (line.label ? text(line.label + ": ", true) : "") + text((style === "bullet" ? "•   " : "") + line.text, bold);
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
    const body = pages.map((page, n) => page.map((line, i) => paragraph(line, n > 0 && i === 0)).join("")).join("");
    const document = `<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}
        <w:sectPr><w:pgSz w:w="${width}" w:h="${height}"/><w:pgMar w:top="${margin}" w:bottom="${margin}" w:left="${margin}" w:right="${margin}"
        w:header="300" w:footer="300" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    return zipSync({
        "[Content_Types].xml": strToU8(xml + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
            <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`),
        "_rels/.rels": strToU8(xml + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
        "word/_rels/document.xml.rels": strToU8(xml + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            ${links.map((url, i) => `<Relationship Id="h${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escape(url)}" TargetMode="External"/>`).join("")}</Relationships>`),
        "word/document.xml": strToU8(xml + document),
    });
}
