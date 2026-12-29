/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Preview
 */

import type { CareerAPI, CareerProfile, Details } from "@get-hired/career-profile";
import { classic, type ResumeFormat, type ResumeVersion } from "@get-hired/career-profile/resume";
import { usage } from "@get-hired/career-profile/layout";
import { SudoButton } from "@sudoui-react/button/styled";
import { Minus, Plus, Scan } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useProof } from "./measurement.ts";
import { Proof } from "./proof.tsx";
import { Suggestions } from "./suggestions.tsx";

const minZoom = 10;
const maxZoom = 200;

export function Preview({
    career,
    version,
    profile,
    details,
    locked,
    change,
}: {
    career: Pick<CareerAPI, "renderResume" | "suggestFit" | "cancelFit">;
    version: ResumeVersion;
    profile: CareerProfile;
    details?: Details | null | undefined;
    locked: boolean;
    change: (patch: Partial<ResumeVersion>) => void;
}) {
    const { plan, bytes, status: message } = useProof(career, version, details);
    const [status, setStatus] = useState("");
    const [zoom, setZoom] = useState(0);
    const [bounds, setBounds] = useState({ width: 600, height: 740 });
    const [view, setView] = useState<"live" | "suggest">("live");
    const [saving, save] = useState(false);
    useLayoutEffect(() => {
        setView("live");
        setStatus("");
    }, [profile, version, details]);
    const width = plan?.sheet.width ?? 816;
    const height = plan?.sheet.height ?? 1056;
    const fit = Math.floor(100 * Math.min(bounds.width / width, bounds.height / height, 1));
    const percent = zoom || Math.max(minZoom, fit);
    function adjustZoom(step: number) {
        const next = Math.min(maxZoom, Math.max(minZoom, percent + step));
        if (next !== percent) {
            setZoom(next);
        }
    }
    const overflow = plan && (plan.tooTall || plan.pages.length > (version.pages === "auto" ? 2 : version.pages));
    const design = version.design ?? classic;
    const applied = plan?.sheet.design;
    const stats = plan && usage(plan, version.pages);
    const adjusted =
        applied &&
        (applied.size !== design.size ||
            applied.density !== design.density ||
            applied.margin !== design.margin ||
            plan.sheet.tighten !== "none");
    const disabled = !bytes || !!overflow || saving;
    async function download(format: Exclude<ResumeFormat, "preview">) {
        save(true);
        try {
            const result = await career.renderResume(version, format);
            const getExportStatus = () => {
                if ("error" in result) {
                    return result.error;
                }
                if ("saved" in result) {
                    return "Saved " + format.toUpperCase();
                }
                return "Export cancelled.";
            };
            setStatus(getExportStatus());
        } catch {
            setStatus("Export failed.");
        } finally {
            save(false);
        }
    }
    return (
        <section
            className="rv-preview"
            aria-label="Print preview"
        >
            <div className="rv-toolbar">
                <div
                    className="rv-zoom"
                    hidden={view !== "live"}
                >
                    <button
                        type="button"
                        aria-label="Zoom out"
                        aria-disabled={percent === minZoom}
                        onClick={() => void adjustZoom(-10)}
                    >
                        <Minus size={15} />
                    </button>
                    <output aria-label="Preview zoom">{percent}%</output>
                    <button
                        type="button"
                        aria-label="Zoom in"
                        aria-disabled={percent === maxZoom}
                        onClick={() => void adjustZoom(10)}
                    >
                        <Plus size={15} />
                    </button>
                    <button
                        type="button"
                        title="Fit page"
                        aria-label="Fit page"
                        aria-pressed={zoom === 0}
                        onClick={() => void setZoom(0)}
                    >
                        <Scan size={16} />
                    </button>
                </div>
                {view === "suggest" && (
                    <button
                        type="button"
                        className="cp-link"
                        onClick={() => void setView("live")}
                    >
                        Live preview
                    </button>
                )}
                <button
                    type="button"
                    className="cp-link"
                    disabled={disabled}
                    onClick={() => void download("tex")}
                >
                    Export .tex
                </button>
                <button
                    type="button"
                    className="cp-link"
                    disabled={disabled}
                    onClick={() => void download("zip")}
                >
                    LaTeX project (.zip)
                </button>
                <SudoButton
                    type="button"
                    size="small"
                    variant="outline"
                    isDisabled={disabled}
                    onClick={() => void download("docx")}
                >
                    Export DOCX
                </SudoButton>
                <SudoButton
                    type="button"
                    size="small"
                    isDisabled={disabled}
                    onClick={() => void download("pdf")}
                >
                    Export PDF
                </SudoButton>
            </div>
            <div className="rv-area">
                {view === "live" && bytes && (
                    <Proof
                        bytes={bytes}
                        plan={plan}
                        width={(width * percent) / 100}
                        onResize={setBounds}
                    />
                )}
                {view === "live" && !bytes && <p className="rv-message">{message}</p>}
                {view === "suggest" && details && plan && (
                    <Suggestions
                        career={career}
                        version={version}
                        profile={profile}
                        plan={plan}
                        details={details}
                        locked={locked}
                        change={change}
                    />
                )}
            </div>
            <div
                className="rv-status"
                role="status"
            >
                {stats && applied && (
                    <>
                        <span>
                            {version.pages === "auto"
                                ? "Auto · " + plan.pages.length
                                : plan.pages.length + " / " + version.pages}{" "}
                            {version.pages === 1 || (version.pages === "auto" && plan.pages.length === 1)
                                ? "page"
                                : "pages"}{" "}
                            · {design.paper}
                        </span>
                        <span title={stats.pages.map((p, i) => "Page " + (i + 1) + " · " + p + "%").join("\n")}>
                            {stats.percent}% used
                        </span>
                        {adjusted && (
                            <span>
                                Auto fit · {plan.sheet.tighten === "none" ? applied.density : plan.sheet.tighten} ·{" "}
                                {applied.size} pt · {applied.margin} in
                            </span>
                        )}
                        {overflow && (
                            <strong>{plan.tooTall ? "Entry too tall" : stats.percent - 100 + "% over limit"}</strong>
                        )}
                        {overflow && !design.auto && (
                            <button
                                className="cp-link"
                                type="button"
                                disabled={locked}
                                onClick={() => void change({ design: { ...design, auto: true } })}
                            >
                                Optimize layout
                            </button>
                        )}
                        {overflow && version.pages === 1 && (
                            <button
                                className="cp-link"
                                type="button"
                                disabled={locked}
                                onClick={() => void change({ pages: 2 })}
                            >
                                Use two pages
                            </button>
                        )}
                        {view === "live" && !!plan.highlights.length && (
                            <button
                                type="button"
                                className="cp-link"
                                onClick={() => void setView("suggest")}
                            >
                                Suggest shorter content
                            </button>
                        )}
                    </>
                )}
                {status && <span>{status}</span>}
            </div>
        </section>
    );
}
