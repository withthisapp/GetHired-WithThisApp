/**
 * @author GetHired Contributors
 * @package Agent Assistant
 * @namespace Root
 * @description Resume
 */

import { AssistantError, type ModelClient } from "@get-hired/agent-runtime";
import { editDocuments } from "./editor.ts";
import { supportedNumbers } from "./evidence.ts";
import type { DocumentRenderer } from "./documents.ts";
import type { CareerProfile } from "@get-hired/career-profile";
import { templateSchema, type Preferences } from "@get-hired/career-profile";
import {
    compose,
    designSchema,
    applyChoices,
    type FitRequest,
    type FitSuggestions,
} from "@get-hired/career-profile/resume";
import { z } from "zod";

const preference =
    "A starred bullet is a user preference. Favor it among equally relevant options. " +
    "It never requires inclusion or supports a claim by itself. Keep preference markers out of the output. ";
const unreliable = "The model returned an incomplete or unsupported result. Please retry.";
const suggestions = z.strictObject({
    edits: z.array(
        z.strictObject({
            index: z.number().int(),
            action: z.enum(["shorten", "omit"]),
            text: z.string(),
            reason: z.string(),
        }),
    ),
    template: templateSchema,
});

export async function suggestFit(
    client: ModelClient,
    profile: CareerProfile,
    input: FitRequest,
    sectionOrder: Preferences["documents"]["sectionOrder"],
    renderer: DocumentRenderer,
): Promise<FitSuggestions> {
    const { design, entries, pages } = compose(input.version, profile, {});
    const selected = entries.flatMap((e) => e.bulletIds.map((id, i) => ({ id, text: e.bullets[i], kind: e.kind })));
    const starred = new Set(profile.facts.filter((f) => f.starred).map((f) => f.id));
    const points = input.points.map(({ id, text, height }, i) => {
        const source = selected.find((s) => s.id === id);
        if (!source || source.text !== text) {
            throw new AssistantError("Highlights changed. Review the selection again.");
        }
        return { index: i + 1, text, height, kind: source.kind, starred: starred.has(id) };
    });
    if (
        selected.length !== points.length ||
        new Set(input.points.map((p) => p.id)).size !== points.length ||
        points.reduce((sum, p) => sum + p.text.length, 0) > 50000
    ) {
        throw new AssistantError("Review the selection and limit highlights to 50,000 characters.");
    }

    const fixed = sectionOrder === "fixed";
    type Proposal = z.infer<typeof suggestions> & { order?: FitSuggestions["order"] };
    return editDocuments<Proposal, FitSuggestions>(client, {
        feature: "fit",
        job: input.job,
        create: fixed ? suggestions : suggestions.extend({ order: designSchema.shape.order }),
        instruction:
            preference +
            "Propose shortening or omitting highlights to fit. Use measured heights and target pages. Keep wording faithful to each indexed original. Preserve its language. For omission return empty text. Give reasons and a template. Avoid unnecessary cuts. " +
            (fixed ? "Keep the current section order." : "Supply the complete section order."),
        context: {
            points,
            targetPages: pages,
            pagePercentages: input.usage,
            template: design.template,
            paper: design.paper,
            order: design.order,
        },
        previous: points.map((p) => p.text),
        edit: (result, index, text) => {
            const edits = result.edits.slice();
            const old = edits[index];
            if (!old) {
                throw new AssistantError(unreliable);
            }
            edits[index] = { ...old, text, action: text ? "shorten" : "omit" };
            return { ...result, edits };
        },
        build(result) {
            const seen = new Set<number>();
            const edits = result.edits.map(({ index, text, action, reason }) => {
                const point = input.points[index - 1];
                if (!point || seen.has(index)) {
                    throw new AssistantError(unreliable);
                }
                seen.add(index);
                const shorter = text.trim();
                if (
                    action === "shorten" &&
                    (!shorter || shorter.length >= point.text.length || !supportedNumbers(shorter, point.text))
                ) {
                    throw new AssistantError(unreliable);
                }
                return { id: point.id, text: action === "omit" ? null : shorter, reason: reason.slice(0, 400) };
            });
            const order = fixed ? design.order : result.order;
            if (!order) {
                throw new AssistantError(unreliable);
            }
            const value = { edits, order, template: result.template };
            const selectedVersion = applyChoices(input.version, profile, value, [
                "order",
                "template",
                ...edits.map((e) => e.id),
            ]);
            return {
                value,
                wording: edits.map((e) => e.text ?? ""),
                review: { originals: points, changes: result.edits.map((edit, line) => ({ line, ...edit })) },
                render: () => renderer.resume(selectedVersion),
            };
        },
    });
}
