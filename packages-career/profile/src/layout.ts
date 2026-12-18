/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Layout
 */

import { sectionNames, type Design, type ResumeDocument } from "./resume.ts";

export type Line = {
    style: "name" | "headline" | "contact" | "section" | "title" | "sub" | "bullet" | "body";
    text: string; right?: string; keep?: boolean; link?: string; label?: string; id?: string;
};
const join = (parts: (string | undefined | null)[], sep = " · ") => parts.filter(Boolean).join(sep);
function date(value: string, format: Design["dates"]) {
    if (!value || value === "present") return value ? "Present" : "";
    if (format === "Numeric") return value.slice(5) + "/" + value.slice(0, 4);
    return new Date(value + "-01T00:00Z").toLocaleString("en-US", {
        month: format === "Long" ? "long" : "short", year: "numeric", timeZone: "UTC",
    });
}

export function lines({ name, headline, contact, entries, skills, design }: ResumeDocument) {
    const rows: Line[] = [];
    if (name) rows.push({ style: "name", text: name, keep: true });
    if (headline) rows.push({ style: "headline", text: headline, keep: true });
    if (contact.length) rows.push({ style: "contact", text: join(contact, "  |  ") });
    for (const kind of design.order) {
        const items = entries.filter(e => e.kind === kind);
        if (kind === "skills" ? !skills.size : !items.length) continue;
        rows.push({ style: "section", text: sectionNames[kind], keep: true });
        if (kind === "skills") {
            for (const [label, values] of skills) rows.push({ style: "body", label, text: values.join(", ") });
            continue;
        }
        for (const e of items) {
            const dates = join([date(e.start, design.dates), date(e.end, design.dates)], " – ");
            if (kind === "certification") {
                rows.push({ style: "body", text: join([e.title, e.organization]), link: e.url, right: dates });
                continue;
            }
            const project = kind === "project";
            const details = project ? join([e.role, e.organization, e.keywords?.join(", ")]) :
                join([e.title, e.area, e.score && "GPA " + e.score]);
            const notes = [e.summary, e.courses?.join(", ")].filter((s): s is string => !!s);
            const hasNotes = !!(notes.length || e.bullets.length);
            rows.push({
                style: "title", text: project ? e.title : e.organization!, right: project ? join([e.url, dates]) : dates,
                keep: !!details || hasNotes
            });
            if (details) rows.push({ style: "sub", text: details, right: e.location, keep: hasNotes });
            for (const text of notes) rows.push({ style: "bullet", text });
            e.bullets.forEach((text, i) => rows.push({ style: "bullet", text, id: e.bulletIds[i] }));
        }
    }
    return rows;
}

export function escape(value: string) {
    return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function markup(row: Line, print = false) {
    const text = escape(row.text);
    const link = row.link && /^https?:\/\//i.test(row.link);
    const body = link && print ? `<a href="${escape(row.link!)}">${text}</a>` : link ? `<u>${text}</u>` : text;
    const label = row.label ? `<b>${escape(row.label)}: </b>` : "";
    const right = row.right ? `<aside>${escape(row.right)}</aside>` : "";
    return `<div class="${row.style}"><span>${label}${body}</span>${right}</div>`;
}

export function sheet(design: Design, tighten: "headings" | "spacing" | "none" = "none") {
    const [width, height] = design.paper === "Letter" ? [816, 1056] : [210 * 96 / 25.4, 297 * 96 / 25.4];
    const { margin, size, font } = design;
    const inset = margin * 96;
    const gap = { Roomy: 1.35, Standard: 1, Tight: 0.47 }[design.density];
    const headerGap = tighten === "none" ? gap : 0.47;
    const rowGap = tighten === "spacing" ? 0.47 : gap;
    const leading = { Roomy: 1.25, Standard: 1.16, Tight: 1.09 }[design.density];
    const room = height - 2 * inset - 4;
    const modern = design.template === "Modern";
    const compact = design.template === "Compact";
    const accent = modern ? "116957" : compact ? "263344" : "20344C";
    const nameSize = size + (compact ? 8 : 12);
    const headingSize = size + (compact ? 0.5 : 2);
    const css = `
        @page { size:${design.paper}; margin:0 }
        * { box-sizing:border-box }
        article { margin:0; padding:${inset}px; width:${width}px; height:${height - 1}px; background:white;
            color:#151b23; font:${size}pt/${leading} "${font}",serif; break-after:page; text-align:left;
            letter-spacing:normal; white-space:normal; word-break:normal; direction:ltr; }
        article:last-child { break-after:auto }
        div { display:flex; justify-content:space-between; gap:8pt; overflow-wrap:anywhere; padding:${rowGap}pt 0; }
        aside { font-weight:400; flex-shrink:0; text-align:right; max-width:49%; }
        .name,.contact,.headline { justify-content:center; text-align:center; }
        .name { font-weight:bold; font-variant:small-caps; font-size:${nameSize}pt; }
        .contact,.headline,.sub { font-size:${Math.max(9, size - 0.5)}pt; }
        .headline,.sub { font-style:italic; }
        .section { font-size:${headingSize}pt; font-variant:small-caps; font-weight:bold; color:#${accent};
            padding-top:${headerGap * 6}pt; letter-spacing:.5pt; border-bottom:.7pt solid currentColor; }
        .title { font-weight:bold; padding-top:${headerGap * 4}pt; }
        .sub { padding-top:0; }
        .bullet { padding-left:14pt; position:relative; }
        .bullet::before { content:"•"; position:absolute; left:3pt; }
        a,u { color:inherit; text-decoration:underline; text-underline-offset:1pt; }
        ${modern ? `
            .name,.headline,.contact { justify-content:flex-start; text-align:left; font-variant:normal; }
            .headline { font-style:normal; color:#116957; }
            .section { font-variant:normal; border-width:1.2pt; }
            .sub { color:#394752; font-style:normal; }
            .bullet::before { color:#116957; }
        ` : compact ? `
            .section { font-variant:normal; text-transform:uppercase; letter-spacing:.8pt; }
            .sub { font-style:normal; }
            .bullet { padding-left:11pt; }
        ` : ""}
    `;
    return {
        design, width, height, inset, room, gap: rowGap, headerGap, leading, tighten, css,
        nameSize, headingSize, accent, modern, compact
    };
}
export type Sheet = ReturnType<typeof sheet>;

export function paginate(rows: Line[], heights: number[], page: Sheet) {
    const pages: Line[][] = [[]];
    const used = [0];
    let tooTall = false;
    for (let i = 0; i < rows.length; i++) {
        const first = i;
        let height = heights[i];
        while (rows[i].keep && i + 1 < rows.length) height += heights[++i];
        // Move a short entry intact instead of stranding its final bullet.
        if (rows.slice(first, i + 1).some(row => row.style === "title")) {
            let end = i;
            let total = height;
            while (rows[end + 1]?.style === "bullet") total += heights[++end];
            if (total <= page.room / 4 && total + used.at(-1)! > page.room) {
                i = end;
                height = total;
            }
        }
        if (height > page.room) tooTall = true;
        if (used.at(-1)! + height > page.room && pages.at(-1)!.length) {
            pages.push([]);
            used.push(0);
        }
        used[used.length - 1] += height;
        pages.at(-1)!.push(...rows.slice(first, i + 1));
    }
    const highlights = rows.flatMap((line, index) => line.id ? [{ id: line.id, text: line.text, height: heights[index] }] : []);
    return { pages, used, tooTall, sheet: page, highlights };
}

export function* styles(design: Design) {
    yield sheet(design);
    if (!design.auto) return;
    // Exhaust spacing and leading before changing the margins or font.
    const tight: Design = { ...design, density: "Tight" };
    if (design.density !== "Tight") {
        yield sheet(design, "headings");
        yield sheet(design, "spacing");
        yield sheet({ ...tight });
    }
    if (tight.margin > 0.4) {
        tight.margin = 0.4;
        yield sheet({ ...tight });
    }
    for (let size = design.size - 0.5; size >= 9; size -= 0.5) yield sheet({ ...tight, size });
}

// Screen and print measure in different processes. Both drive this same search
// with unscaled row heights, including the fallback to the first readable pair.
export function* layout(rows: Line[], data: Pick<ResumeDocument, "design" | "pages">):
    Generator<Sheet, ReturnType<typeof paginate>, number[]> {
    let pair: ReturnType<typeof paginate> | undefined;
    let last: ReturnType<typeof paginate> | undefined;
    for (const page of styles(data.design)) {
        if (data.pages === "auto" && page.design.size < Math.min(data.design.size, 10)) break;
        const heights = yield page;
        const plan = last = paginate(rows, heights, page);
        if (plan.tooTall) continue;
        if (data.pages !== "auto") {
            if (plan.pages.length <= data.pages) return plan;
            continue;
        }
        if (plan.pages.length === 1) return plan;
        if (plan.pages.length !== 2 || pair) continue;
        pair = plan;
        // Prefer a section or entry boundary near the midpoint. Never move
        // a heading away from its first row or break an intact entry.
        const total = plan.used[0] + plan.used[1];
        let first = 0;
        for (let i = 1; i < rows.length; i++) {
            first += heights[i - 1];
            if (first > page.room || total - first > page.room || rows[i - 1].keep || rows[i].style === "bullet") continue;
            if (Math.abs(total - 2 * first) >= Math.abs(plan.used[0] - plan.used[1])) continue;
            plan.pages = [rows.slice(0, i), rows.slice(i)];
            plan.used = [first, total - first];
        }
    }
    return pair ?? last!;
}

export function usage(plan: ReturnType<typeof paginate>, target: ResumeDocument["pages"]) {
    // Include the space lost at forced breaks in the total. Round overflows up.
    const total = target === "auto" && plan.pages.length === 2 ? plan.used[0] + plan.used[1] : plan.used.reduce((sum, height, i) =>
        sum + (i < plan.used.length - 1 ? Math.max(height, plan.sheet.room) : height), 0);
    const ratio = total / (plan.sheet.room * (target === "auto" ? Math.min(2, plan.pages.length) : target));
    return {
        percent: ratio > 1 ? Math.ceil(ratio * 100) : Math.round(ratio * 100),
        pages: plan.used.map(n => Math.ceil(n * 100 / plan.sheet.room)),
    };
}
