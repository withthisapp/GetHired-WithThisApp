/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main_Tex
 * @description Template
 */

import type { Line, Sheet } from "@get-hired/career-profile/layout";
import type { Design } from "@get-hired/career-profile/resume";

const raw = String.raw;
// Old drafts keep their stored font choice. Use portable counterparts for PDF.
const families = {
    XCharter: "XCharter",
    Heros: "texgyreheros",
    Termes: "texgyretermes",
    Pagella: "texgyrepagella",
    "Times New Roman": "texgyretermes",
    Arial: "texgyreheros",
    Helvetica: "texgyreheros",
    Georgia: "texgyrepagella",
};
export function fonts(design: Design) {
    const face = families[design.font];
    const file = (style: string) => face + "-" + style + ".otf";
    return face === "XCharter"
        ? ([file("Roman"), file("Bold"), file("Italic")] as const)
        : ([file("regular"), file("bold"), file("italic")] as const);
}

// Encode TeX syntax as character primitives, including both carets in ^^ escapes.
// Never interpolate user data into a command name, path, dimension or raw macro.
export function texText(value: string) {
    return value
        .normalize("NFC")
        .replace(/[\s\x00-\x1f\x7f]+/g, " ")
        .trim()
        .replace(
            /[\\{}%$&#_^~]|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]+/gu,
            (token) =>
                /^[\x00-\x7f]/.test(token)
                    ? "\\char" + token.charCodeAt(0) + "{}"
                    : "{\\cjk " + [...token].join("\\allowbreak{}") + "}",
        );
}

function link(address: string, label: string) {
    const target = /^[^\s@]+@[^\s@]+$/.test(address) ? "mailto:" + address : address;
    if (!/^(?:https?:\/\/|mailto:)[a-zA-Z0-9./?@:+_=~-]+$/i.test(target) || !URL.canParse(target)) {
        return texText(label);
    }
    return raw`\href{${target.replaceAll("_", "\\_").replaceAll("~", "\\string~")}}{${texText(label)}}`;
}

// Classic follows Resume/templates/resume.tex.j2 (Jake's Resume): a centered
// header, ruled section titles, dates above locations and hanging bullets.
function rowText(row: Line, page: Sheet) {
    const { modern, compact, design, gap, headerGap, leading, nameSize, headingSize } = page;
    const style = row.style;
    const small = ["headline", "contact", "sub"].includes(style);
    let size;
    if (style === "name") {
        size = nameSize;
    } else if (style === "section") {
        size = headingSize;
    } else if (small) {
        size = Math.max(9, design.size - 0.5);
    } else {
        size = design.size;
    }
    const head = ["name", "headline", "contact"].includes(style);
    let start;
    if (style === "section") {
        start = 11 * headerGap;
    } else if (style === "title") {
        start = 6 * headerGap;
    } else if (style === "bullet" || style === "contact") {
        start = 2.5 * gap;
    } else {
        start = gap;
    }
    let indent;
    if (compact) {
        indent = 10;
    } else if (modern) {
        indent = 14;
    } else {
        indent = 18;
    }
    const format = raw`\fontsize{${size}pt}{${(size * leading).toFixed(2)}pt}\selectfont\spaceskip=${Math.max(3.2, size * 0.29).toFixed(2)}pt`;
    let text = row.link ? link(row.link, row.text) : texText(row.text);
    if (style === "contact") {
        const items = row.text.split("  |  ");
        const firstURL = items.findIndex((item) => /^https?:\/\//i.test(item));
        const parts =
            firstURL > 0 && row.text.length > 76 ? [items.slice(0, firstURL), items.slice(firstURL)] : [items];
        text = parts
            .map((group) => group.map((item) => link(item, item)).join(compact ? " · " : " | "))
            .join("\\par\\strut ");
    }
    if (row.label) {
        text = raw`\textbf{${texText(row.label)}:} ${text}`;
    }
    if (style === "name") {
        text = raw`\bfseries ${text}`;
    }
    if (style === "section") {
        const title = compact || modern ? texText(row.text.toUpperCase()) : texText(row.text);
        text = raw`\color{accent}\bfseries ${title}\par\nobreak\vskip 2pt\hrule height ${modern ? 1.1 : 0.5}pt`;
    }
    if (style === "headline" || style === "sub") {
        const getTextStyle = () => {
            if (modern) {
                return "\\color{accent} ";
            }
            if (compact) {
                return "";
            }
            return "\\itshape ";
        };
        text = getTextStyle() + text;
    }
    if (style === "title") {
        text = raw`\textbf{${text}}`;
    }
    if (style === "bullet") {
        // Keep a short final word with its predecessor.
        text = text.replace(
            / (\p{L}{1,10} [\p{L}\p{N}]{1,10}[.!?]?)$/u,
            (_, tail: string) => " " + tail.replace(" ", "~"),
        );
        text = raw`\hangindent=${indent}pt\hangafter=1\makebox[${indent}pt][l]{\color{accent}•}${text}`;
    }
    if (row.right) {
        text += raw`\hskip 6pt plus 1fill\penalty0\hbox{}${texText(row.right)}`;
    }
    return raw`\entry{\vskip ${start.toFixed(2)}pt \color{ink} ${format} ${head && !modern ? "\\centering" : "\\raggedright"}\strut ${text}\par\vskip ${gap.toFixed(2)}pt}`;
}

function preamble(page: Sheet, cjk: boolean, measure: boolean) {
    const [regular, bold, italic] = fonts(page.design);
    // Some PDF readers split tight TeX Gyre pairs such as "Ty" in TypeScript.
    const features = regular.startsWith("texgyre") ? "-liga;-kern" : "-liga";
    const getAccentColor = () => {
        if (page.modern) {
            return "106957";
        }
        if (page.compact) {
            return "263344";
        }
        return "151B23";
    };
    return raw`% Generated by Get Hired with XeLaTeX / Tectonic
% Classic layout inspired by Meng Wang's Resume and https://github.com/jakegut/resume
\documentclass[11pt,${page.design.paper === "A4" ? "a4paper" : "letterpaper"}]{article}
\usepackage[margin=${page.design.margin.toFixed(4)}in]{geometry}
\DeclareFontFamily{TU}{resume}{}
\DeclareFontShape{TU}{resume}{m}{n}{<->"[${regular}]:${features}"}{}
\DeclareFontShape{TU}{resume}{b}{n}{<->"[${bold}]:${features}"}{}
\DeclareFontShape{TU}{resume}{bx}{n}{<->ssub*resume/b/n}{}
\DeclareFontShape{TU}{resume}{m}{it}{<->"[${italic}]:${features}"}{}
\renewcommand{\rmdefault}{resume}
${
    cjk
        ? raw`\DeclareFontFamily{TU}{fallback}{}
\DeclareFontShape{TU}{fallback}{m}{n}{<->"[NotoSansCJKsc-Regular.otf]"}{}
\newcommand{\cjk}{\fontfamily{fallback}\fontseries{m}\fontshape{n}\selectfont}`
        : ""
}
\usepackage{xcolor}
\definecolor{ink}{HTML}{151B23}
\definecolor{accent}{HTML}{${getAccentColor()}}
\usepackage[hidelinks,unicode]{hyperref}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0pt}
\newbox\itembox
\newcommand{\entry}[1]{\setbox\itembox=\vbox{\hsize=\textwidth\linewidth=\textwidth\normalbaselines #1}%
${measure ? raw`\typeout{GHHEIGHT=\the\dimexpr\ht\itembox+\dp\itembox\relax}` : raw`\nointerlineskip\box\itembox`}}
\begin{document}
\raggedbottom
\topskip=0pt
\hyphenpenalty=10000
\exhyphenpenalty=10000
\tracinglostchars=2
`;
}

export function source(pages: Line[][], page: Sheet, measure = false) {
    const body = pages.map((rows) => rows.map((row) => rowText(row, page)).join("\n")).join("\n\\newpage\n");
    return (
        preamble(page, body.includes("\\cjk "), measure) + body + (measure ? "\n\\null" : "") + "\n\\end{document}\n"
    );
}
