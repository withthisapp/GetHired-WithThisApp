/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Appearance
 */

import {
    combinedHeading,
    visibleSections,
    sectionNames,
    withTemplate,
    type Design,
} from "@get-hired/career-profile/resume";
import { ArrowDown, ArrowUp } from "lucide-react";
export function Appearance({
    value,
    apply,
    compact,
    saveDesign,
}: {
    value: Design;
    apply: (design: Design) => void;
    compact: boolean;
    saveDesign(): Promise<void>;
}) {
    const sections = visibleSections(value.order, compact);
    const sectionLabel = (key: Design["order"][number]) =>
        compact && key === "skills" ? combinedHeading : sectionNames[key];
    function update(patch: Partial<Design>) {
        apply({ ...value, ...patch });
    }
    function select(key: "font" | "dates" | "paper" | "density", label: string, options: string[]) {
        return (
            <label>
                {label}
                <select
                    value={value[key]}
                    onChange={(e) => void update({ [key]: e.target.value })}
                >
                    {options.map((option) => (
                        <option key={option}>{option}</option>
                    ))}
                </select>
            </label>
        );
    }
    return (
        <div className="cp-editor rv-design">
            <div
                className="rv-templates"
                role="group"
                aria-label="Template"
            >
                {(["Classic", "Modern", "Compact"] as const).map((t) => (
                    <button
                        type="button"
                        key={t}
                        aria-pressed={value.template === t}
                        onClick={() => void apply(withTemplate(value, t))}
                    >
                        <span aria-hidden="true">Aa</span>
                        {t}
                    </button>
                ))}
            </div>
            <div className="rv-pair">
                {select("paper", "Paper", ["Letter", "A4"])}
                {select("dates", "Dates", ["Short", "Numeric", "Long"])}
            </div>
            <button
                type="button"
                className="cp-link"
                onClick={() => void saveDesign()}
            >
                Use this template and paper by default
            </button>
            {select("font", "Font", ["XCharter", "Heros", "Termes", "Pagella"])}
            <div className="rv-pair">
                <label>
                    Font size · {value.size} pt
                    <input
                        type="range"
                        min="9"
                        max="13"
                        step="0.5"
                        value={value.size}
                        onChange={(e) => void update({ size: +e.target.value })}
                    />
                </label>
                <label>
                    Margins · {value.margin} in
                    <input
                        type="range"
                        min="0.3"
                        max="1"
                        step="0.05"
                        value={value.margin}
                        onChange={(e) => void update({ margin: +e.target.value })}
                    />
                </label>
            </div>
            {select("density", "Density", ["Roomy", "Standard", "Tight"])}
            <label className="cp-check">
                <input
                    type="checkbox"
                    checked={value.auto}
                    onChange={(e) => void update({ auto: e.target.checked })}
                />
                Optimize layout automatically
            </label>
            <small>Reduce spacing, margins and type size only as needed. The preview shows the applied settings.</small>
            <h2>Section order</h2>
            <div>
                {sections.map((key, i) => (
                    <div
                        className="rv-pick"
                        key={key}
                    >
                        <span>{sectionLabel(key)}</span>
                        {[-1, 1].map((step) => (
                            <button
                                key={step}
                                type="button"
                                disabled={!sections[i + step]}
                                aria-label={(step < 0 ? "Move up " : "Move down ") + sectionLabel(key)}
                                onClick={() => {
                                    const order = [...value.order];
                                    const neighbor = sections[i + step]!;
                                    const index = order.indexOf(key);
                                    const target = order.indexOf(neighbor);
                                    [order[index], order[target]] = [neighbor, key];
                                    update({ order });
                                }}
                            >
                                {step < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                            </button>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}
