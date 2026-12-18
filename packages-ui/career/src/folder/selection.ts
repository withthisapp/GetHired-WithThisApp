/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Folder
 * @description Selection
 */

import { documentSchema, folderCharacters } from "@get-hired/career-profile/import";
import type { scanFolder } from "../discovery.ts";
export type Scan = Awaited<ReturnType<typeof scanFolder>>;

export function suggested(result: Scan, limit: number) {
    const indices: number[] = [];
    let size = 0;
    result.candidates.forEach(({ doc, score, reviewed }, i) => {
        const length = doc.pages.join("").length;
        if (!reviewed && score && indices.length < limit && size + length <= folderCharacters) {
            size += length;
            indices.push(i);
        }
    });
    return indices;
}

export function selection(scan: Scan, selected: number[], limit: number) {
    const documents = selected.flatMap((i) => scan.candidates[i]?.doc ?? []);
    const characters = documents.reduce((n, doc) => n + doc.pages.join("").length, 0);
    const valid =
        selected.length > 0 &&
        documents.length === selected.length &&
        selected.length <= limit &&
        characters <= folderCharacters &&
        documents.every((doc) => documentSchema.safeParse(doc).success);

    return { documents, valid, characters };
}
