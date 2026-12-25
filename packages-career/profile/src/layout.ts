/**
 * @author GetHired Contributors
 * @package Career Profile
 * @namespace Root
 * @description Layout
 */

import { combinedHeading, visibleSections, sectionNames, type Design, type ResumeDocument } from "./document.ts";

export type Line = {
    style: "name" | "headline" | "contact" | "section" | "title" | "sub" | "bullet" | "body" | "paragraph";
    text: string;
    right?: string | undefined;
    keep?: boolean;
    link?: string | undefined;
    label?: string;
    id?: string | undefined;
};
const join = (parts: (string | undefined | null)[], sep = " · ") => parts.filter(Boolean).join(sep);
function date(value: string, format: Design["dates"]) {
    if (!value || value === "present") {
        return value ? "Present" : "";
    }
    if (format === "Numeric") {
        return value.slice(5) + "/" + value.slice(0, 4);
    }
    return new Date(value + "-01T00:00Z").toLocaleString("en-US", {
        month: format === "Long" ? "long" : "short",
        year: "numeric",
        timeZone: "UTC",
    });
}

export function lines({ name, headline, contact, entries, skills, compactSkills, design }: ResumeDocument) {
    const rows: Line[] = [];
    if (name) {
        rows.push({ style: "name", text: name, keep: true });
    }
    if (headline) {
        rows.push({ style: "headline", text: headline, keep: true });
    }
    if (contact.length) {
        rows.push({ style: "contact", text: join(contact, "  |  ") });
    }
    for (const kind of visibleSections(design.order, compactSkills)) {
        const listSkills = kind === "skills" && skills.size > 0;
        const entryKind = compactSkills && kind === "skills" ? "certification" : kind;
        const items = entries.filter((e) => e.kind === entryKind);
        if (!listSkills && !items.length) {
            continue;
        }
        const key = listSkills ? "skills" : entryKind;
        const heading = design.headings?.[key] ?? (listSkills && items.length ? combinedHeading : sectionNames[key]);
        rows.push({ style: "section", text: heading, keep: true });
        if (listSkills) {
            for (const [label, values] of skills) {
                rows.push({ style: "body", label, text: values.join(", ") });
            }
        }
        for (const e of items) {
            const dates = join([date(e.start, design.dates), date(e.end, design.dates)], " – ");
            if (entryKind === "certification") {
                rows.push({ style: "body", text: join([e.title, e.organization]), link: e.url, right: dates });
                continue;
            }
            const project = kind === "project";
            const details = project
                ? join([e.role, e.organization, e.keywords?.join(", ")])
                : join([e.title, e.area, e.score && "GPA " + e.score]);
            const notes = [e.summary, e.courses?.join(", ")].filter((s): s is string => !!s);
            const hasNotes = !!(notes.length || e.bullets.length);
            rows.push({
                style: "title",
                text: project ? e.title : e.organization!,
                right: project ? join([e.url, dates]) : dates,
                keep: !!details || hasNotes,
            });
            if (details) {
                rows.push({ style: "sub", text: details, right: e.location, keep: hasNotes });
            }
            for (const text of notes) {
                rows.push({ style: "bullet", text });
            }
            e.bullets.forEach((text, i) => rows.push({ style: "bullet", text, id: e.bulletIds[i] }));
        }
    }
    return rows;
}

export function escape(value: string) {
    return value
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

export function sheet(design: Design, tighten: "headings" | "spacing" | "none" = "none") {
    const [width, height] = design.paper === "Letter" ? [816, 1056] : [(210 * 96) / 25.4, (297 * 96) / 25.4];
    const { margin, size } = design;
    const inset = margin * 96;
    const gap = { Roomy: 1.35, Standard: 1, Tight: 0.47 }[design.density];
    const headerGap = tighten === "none" ? gap : 0.47;
    const rowGap = tighten === "spacing" ? 0.47 : gap;
    const leading = { Roomy: 1.25, Standard: 1.16, Tight: 1.09 }[design.density];
    const room = height - 2 * inset - 4;
    const modern = design.template === "Modern";
    const compact = design.template === "Compact";
    let accent;
    if (modern) {
        accent = "116957";
    } else if (compact) {
        accent = "263344";
    } else {
        accent = "20344C";
    }
    const nameSize = size + (compact ? 8 : 12);
    const headingSize = size + (compact ? 0.5 : 2);
    return {
        design,
        width,
        height,
        inset,
        room,
        gap: rowGap,
        headerGap,
        leading,
        tighten,
        nameSize,
        headingSize,
        accent,
        modern,
        compact,
    };
}
export type Sheet = ReturnType<typeof sheet>;

export function paginate(rows: Line[], heights: number[], page: Sheet) {
    if (rows.length !== heights.length) {
        throw new Error("Expected one measurement per resume line");
    }
    const pages: Line[][] = [[]];
    const used = [0];
    let tooTall = false;
    for (let i = 0; i < rows.length; i++) {
        const first = i;
        let height = heights[i]!;
        while (rows[i]!.keep && i + 1 < rows.length) {
            height += heights[++i]!;
        }
        // Move a short entry intact instead of stranding its final bullet.
        if (rows.slice(first, i + 1).some((row) => row.style === "title")) {
            let end = i;
            let total = height;
            while (rows[end + 1]?.style === "bullet") {
                total += heights[++end]!;
            }
            if (total <= page.room / 4 && total + used.at(-1)! > page.room) {
                i = end;
                height = total;
            }
        }
        if (height > page.room) {
            tooTall = true;
        }
        if (used.at(-1)! + height > page.room && pages.at(-1)!.length) {
            pages.push([]);
            used.push(0);
        }
        used[used.length - 1]! += height;
        pages.at(-1)!.push(...rows.slice(first, i + 1));
    }
    const highlights = rows.flatMap((line, index) =>
        line.id ? [{ id: line.id, text: line.text, height: heights[index]! }] : [],
    );
    return { pages, used, tooTall, sheet: page, highlights };
}

export function* styles(design: Design) {
    yield sheet(design);
    if (!design.auto) {
        return;
    }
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
    for (let size = design.size - 0.5; size >= 9; size -= 0.5) {
        yield sheet({ ...tight, size });
    }
}

// Each candidate uses its measured TeX box heights. Keep the first readable pair.
export function* layout(
    rows: Line[],
    data: Pick<ResumeDocument, "design" | "pages">,
): Generator<Sheet, ReturnType<typeof paginate>, number[]> {
    let pair: ReturnType<typeof paginate> | undefined;
    let last: ReturnType<typeof paginate> | undefined;
    for (const page of styles(data.design)) {
        if (data.pages === "auto" && page.design.size < Math.min(data.design.size, 10)) {
            break;
        }
        const heights = yield page;
        const plan = (last = paginate(rows, heights, page));
        if (plan.tooTall) {
            continue;
        }
        if (data.pages !== "auto") {
            if (plan.pages.length <= data.pages) {
                return plan;
            }
            continue;
        }
        if (plan.pages.length === 1) {
            return plan;
        }
        if (plan.pages.length !== 2 || pair) {
            continue;
        }
        pair = plan;
        // Prefer a section or entry boundary near the midpoint. Never move
        // a heading away from its first row or break an intact entry.
        const total = plan.used[0]! + plan.used[1]!;
        let first = 0;
        for (let i = 1; i < rows.length; i++) {
            first += heights[i - 1]!;
            if (first > page.room || total - first > page.room || rows[i - 1]!.keep || rows[i]!.style === "bullet") {
                continue;
            }
            if (Math.abs(total - 2 * first) >= Math.abs(plan.used[0]! - plan.used[1]!)) {
                continue;
            }
            plan.pages = [rows.slice(0, i), rows.slice(i)];
            plan.used = [first, total - first];
        }
    }
    return pair ?? last!;
}

export function usage(plan: ReturnType<typeof paginate>, target: ResumeDocument["pages"]) {
    // Include the space lost at forced breaks in the total. Round overflows up.
    const total =
        target === "auto" && plan.pages.length === 2
            ? plan.used[0]! + plan.used[1]!
            : plan.used.reduce(
                  (sum, height, i) => sum + (i < plan.used.length - 1 ? Math.max(height, plan.sheet.room) : height),
                  0,
              );
    const ratio = total / (plan.sheet.room * (target === "auto" ? Math.min(2, plan.pages.length) : target));
    return {
        percent: ratio > 1 ? Math.ceil(ratio * 100) : Math.round(ratio * 100),
        pages: plan.used.map((n) => Math.ceil((n * 100) / plan.sheet.room)),
    };
}
