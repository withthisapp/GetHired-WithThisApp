/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Application
 * @description Sources
 */

import type { Source } from "@get-hired/career-application";

export function Sources({ items }: { items: Source[] }) {
    return (
        <details>
            <summary>Supporting bullets ({items.length})</summary>
            {items.map((s) => (
                <blockquote key={s.id}>
                    {s.statement}
                    <small>
                        {s.title} · {s.organization ?? "Independent project"}
                    </small>
                </blockquote>
            ))}
        </details>
    );
}
