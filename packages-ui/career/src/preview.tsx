/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Preview
 */

import type { CareerAPI, CareerProfile, Details } from "@get-hired/career-profile";
import { classic, type ResumeVersion } from "@get-hired/career-profile/resume";
import { usage } from "@get-hired/career-profile/layout";
import { SudoButton } from "@sudoui-react/button/styled";
import { Minus, Plus, Scan } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { measure, type Plan } from "./measurement.ts";
import { Proof } from "./proof.tsx";
import { Suggestions } from "./suggestions.tsx";

export function Preview({ career, version, profile, details, change }: {
    career: CareerAPI; version: ResumeVersion; profile: CareerProfile; details?: Details | null;
    change: (patch: Partial<ResumeVersion>) => void;
}) {
    const paper = useRef<HTMLDivElement>(null);
    const area = useRef<HTMLDivElement>(null);
    const [plan, setPlan] = useState<Plan>();
    const [status, setStatus] = useState("");
    const [zoom, setZoom] = useState(0);
    const [bounds, setBounds] = useState({ width: 600, height: 740 });
    const [view, setView] = useState<"live" | "proof" | "suggest">("live");
    const proof = view === "proof";
    const [saving, save] = useState(false);
    useLayoutEffect(() => {
        const target = paper.current!;
        setView("live");
        setStatus("");
        try {
            if (!details) throw new Error(details === null ? "Contact details unavailable." : "Loading details…");
            setPlan(measure(target, version, profile, details));
        } catch (error) {
            target.shadowRoot?.replaceChildren();
            setPlan(undefined);
            setStatus(!version.name.trim() ? "Enter a version name." : error instanceof Error ? error.message : "Preview unavailable.");
        }
    }, [profile, version, details]);
    useLayoutEffect(() => {
        const observer = new ResizeObserver(([entry]) => setBounds({ width: entry.contentRect.width, height: entry.contentRect.height }));
        observer.observe(area.current!);
        return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => { area.current?.scrollTo(0, 0); }, [view]);
    const width = plan?.sheet.width ?? 816;
    const height = plan?.sheet.height ?? 1056;
    const scale = zoom || Math.max(.1, Math.min((bounds.width - 32) / width, (bounds.height - 26) / height, 1));
    useLayoutEffect(() => {
        const root = paper.current?.shadowRoot;
        if (!root || !plan) return;
        const css = root.adoptedStyleSheets[0];
        css.replaceSync(plan.sheet.css + `article{transform-origin:top left; transform:scale(${scale}); box-shadow:0 2px 12px #17333529}`);
        root.querySelectorAll("article").forEach((e, i) => {
            e.style.marginBottom = (Math.max(height, plan.used[i] + plan.sheet.inset * 2) * scale - height + 17) + "px";
            e.setAttribute("aria-label", "Page " + (i + 1));
        });
    }, [scale, plan, height]);
    const overflow = plan && (plan.tooTall || plan.pages.length > (version.pages === "auto" ? 2 : version.pages));
    const design = version.design ?? classic;
    const applied = plan?.sheet.design;
    const stats = plan && usage(plan, version.pages);
    const adjusted = applied && (applied.size !== design.size || applied.density !== design.density ||
        applied.margin !== design.margin || plan.sheet.tighten !== "none");
    const disabled = !plan || !!overflow || saving;
    async function download(format: "pdf" | "docx") {
        save(true);
        try {
            const result = await career.renderResume(version, format);
            setStatus("error" in result ? result.error : "saved" in result ? "Saved " + format.toUpperCase() : "Export cancelled.");
        } catch { setStatus("Export failed."); }
        finally { save(false); }
    }
    return <section className="rv-preview" aria-label="Print preview">
        <div className="rv-toolbar">
            <div className="rv-zoom" hidden={view !== "live"}>
                <button type="button" aria-label="Zoom out" onClick={() => setZoom(Math.max(.25, scale - .1))}><Minus size={15} /></button>
                <span>{Math.round(scale * 100)}%</span>
                <button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(2, scale + .1))}><Plus size={15} /></button>
                <button type="button" title="Fit page" aria-label="Fit page" onClick={() => setZoom(0)}><Scan size={16} /></button>
            </div>
            <button type="button" className="cp-link" disabled={view === "live" && disabled}
                onClick={() => setView(view === "live" ? "proof" : "live")}>{view !== "live" ? "Live preview" : "PDF proof"}</button>
            <SudoButton type="button" size="small" variant="outline" isDisabled={disabled} onClick={() => download("docx")}>Export DOCX</SudoButton>
            <SudoButton type="button" size="small" isDisabled={disabled} onClick={() => download("pdf")}>Export PDF</SudoButton>
        </div>
        <div className="rv-area" ref={area}>
            <div className="rv-paper" ref={paper} style={{ width: width * scale, visibility: view === "live" ? "visible" : "hidden" }} />
            {proof && <Proof career={career} version={version} />}
            {view === "suggest" && details && plan && <Suggestions career={career} version={version} profile={profile}
                plan={plan} details={details} change={change} />}
        </div>
        <div className="rv-status" role="status">
            {stats && plan && applied && <>
                <span>{version.pages === "auto" ? "Auto · " + plan.pages.length : plan.pages.length + " / " + version.pages} {version.pages === 1 || (version.pages === "auto" && plan.pages.length === 1) ? "page" : "pages"} · {design.paper}</span>
                <span title={stats.pages.map((p, i) => "Page " + (i + 1) + " · " + p + "%").join("\n")}>
                    {stats.percent}% used</span>
                {adjusted && <span>Auto fit · {plan.sheet.tighten === "none" ? applied.density : plan.sheet.tighten} · {applied.size} pt · {applied.margin} in</span>}
                {overflow && <strong>{plan.tooTall ? "Entry too tall" : stats.percent - 100 + "% over limit"}</strong>}
                {overflow && !design.auto && <button className="cp-link" type="button"
                    onClick={() => change({ design: { ...design, auto: true } })}>Optimize layout</button>}
                {overflow && version.pages === 1 && <button className="cp-link" type="button"
                    onClick={() => change({ pages: 2 })}>Use two pages</button>}
                {view === "live" && !!plan.highlights.length && <button type="button" className="cp-link"
                    onClick={() => setView("suggest")}>Suggest shorter content</button>}
            </>}
            {status && <span>{status}</span>}
        </div>
    </section>;
}
