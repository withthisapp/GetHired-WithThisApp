/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Resume
 * @description Appearance
 */

import { sectionNames, withTemplate, type Design } from "@get-hired/career-profile/resume";
import { ArrowDown, ArrowUp } from "lucide-react";
export function Appearance({ value, apply }: { value: Design; apply: (design: Design) => void }) {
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
            {select("font", "Font", [
                "XCharter",
                "Heros",
                "Termes",
                "Pagella",
                ...["Times New Roman", "Georgia", "Arial", "Helvetica"].filter((font) => font === value.font),
            ])}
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
                {value.order.map((key, i) => (
                    <div
                        className="rv-pick"
                        key={key}
                    >
                        <span>{sectionNames[key]}</span>
                        {[-1, 1].map((step) => (
                            <button
                                key={step}
                                type="button"
                                disabled={!value.order[i + step]}
                                aria-label={(step < 0 ? "Move up " : "Move down ") + sectionNames[key]}
                                onClick={() => {
                                    const order = [...value.order];
                                    [order[i], order[i + step]] = [order[i + step]!, order[i]!];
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
