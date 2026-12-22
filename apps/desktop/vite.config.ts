/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Root
 * @description Vite Config
 */

import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
    plugins: [
        react(),
        {
            name: "desktop-icon",
            generateBundle() {
                const wordmark = readFileSync(new URL(import.meta.resolve("@get-hired/ui-brand/wordmark.svg")), "utf8");
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 640 640">
                <rect x="64" y="64" width="512" height="512" rx="116" fill="#142e30"/>
                <g transform="translate(138.5 160.5)">${wordmark}</g>
            </svg>`;
                const source = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
                this.emitFile({ type: "asset", fileName: "icon.png", source });
            },
        },
        {
            name: "renderer-startup-budget",
            writeBundle(_, bundle) {
                // Count the whole static graph, including shared chunks, once per renderer.
                const seen = new Set<string>();
                let bytes = 0;
                function visit(name: string) {
                    const chunk = bundle[name];
                    if (!chunk || chunk.type !== "chunk" || seen.has(name)) {
                        return;
                    }
                    seen.add(name);
                    bytes += Buffer.byteLength(chunk.code);
                    chunk.imports.forEach(visit);
                }
                for (const chunk of Object.values(bundle)) {
                    if (chunk.type === "chunk" && chunk.isEntry) {
                        visit(chunk.fileName);
                    }
                }
                const limit = 350_000;
                console.log(
                    "Initial renderer JS: " + bytes + " bytes in " + seen.size + " chunks (budget " + limit + ")",
                );
                if (!bytes || bytes > limit) {
                    this.error("Check the initial renderer imports and lazy loading boundaries.");
                }
            },
        },
    ],
    build: {
        rolldownOptions: {
            input: ["index.html", "indicator.html"],
            onLog(level, warning, log) {
                if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) {
                    return;
                }
                log(level, warning);
            },
        },
    },
});
